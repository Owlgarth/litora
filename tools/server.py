"""Start a server of its own for a proof: own port, own empty database, bots that do not wait.

The database is PostgreSQL, and its server has to run (`./dev.sh db`). With PROOF_DATABASE=sqlite, it is a file in a
folder of its own (`./dev.sh proof --sqlite <name>`). Nothing here touches the database of the real games.
"""

import asyncio
import json
import os
import re
import shutil
import signal
import socket
import sqlite3
import subprocess
import sys
import tempfile
import uuid
from collections.abc import Awaitable, Callable
from pathlib import Path
from types import TracebackType
from typing import Any

import asyncpg
import httpx
from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import ConnectionClosed

BIN = Path(sys.executable).parent
SQLITE = os.environ.get("PROOF_DATABASE") == "sqlite"
HOST = os.environ.get("POSTGRES_HOST", "localhost")
PORT = int(os.environ.get("POSTGRES_PORT", "5433"))
USER = os.environ.get("POSTGRES_USER", "hexgame")
PASSWORD = os.environ.get("POSTGRES_PASSWORD", "hexgame")

type Json = dict[str, Any]

PASSWORD_OF_ALL = "a-password-for-proofs"  # of the profiles that the proofs make

# Whatever .env says, a proof asks no real AI service, and waits for a stand-in as long as usual.
NO_SERVICE = {"AI_BOTS_URL": "", "AI_BOTS_KEY": "", "AI_BOTS_TIMEOUT_S": "60"}


class Failed(Exception):
    pass


def expect(what: str, got: object, wanted: object) -> None:
    if got != wanted:
        raise Failed(f"{what}: expected {wanted!r}, but it is {str(got)[:400]!r}")


def sqlite_sql(file: Path, query: str, args: tuple[Any, ...]) -> list[Any]:
    """The same queries as for PostgreSQL: $1 is ?1 here, and an ID is saved without hyphens."""
    connection = sqlite3.connect(file, timeout=30, autocommit=True)
    connection.row_factory = sqlite3.Row
    # As database.py does it: an index on the nicknames needs it.
    connection.create_function("lower", 1, lambda text: text and text.lower(), deterministic=True)
    try:
        connection.execute("PRAGMA foreign_keys = ON")
        values = [value.hex if isinstance(value, uuid.UUID) else value for value in args]
        return connection.execute(re.sub(r"\$(\d+)", r"?\1", query), values).fetchall()
    finally:
        connection.close()


def numbers(value: Any) -> list[int]:
    """A list of numbers from a row. SQLite has no lists, so there it is saved as JSON."""
    return json.loads(value) if isinstance(value, str) else value


async def sql(database: str, query: str, *args: Any) -> list[Any]:
    connection = await asyncpg.connect(host=HOST, port=PORT, user=USER, password=PASSWORD, database=database)
    try:
        return await connection.fetch(query, *args)
    finally:
        await connection.close()


class Server:
    def __init__(self, **settings: str) -> None:
        self.database = f"hexgame_proof_{uuid.uuid4().hex[:8]}"
        with socket.socket() as free:
            free.bind(("localhost", 0))
            self.port = free.getsockname()[1]
        self.url = f"http://localhost:{self.port}"
        self.env = os.environ | {
            "POSTGRES_DB": self.database,
            "BOT_MIN_THINK_MS": "0",
            "BOT_MAX_THINK_MS": "0",
            "TEST_TOOLS": "true",
            "SQLITE_FILE": "",  # whatever .env says
            **NO_SERVICE,
            "PYTHONPATH": str(Path(__file__).parent.parent / "backend" / "src"),
            **settings,
        }
        self.log = Path(tempfile.gettempdir()) / f"{self.database}.log"
        self.folder = Path(tempfile.gettempdir()) / self.database  # only for SQLite
        self.file = self.folder / "game.db"
        if SQLITE:
            self.env["SQLITE_FILE"] = str(self.file)
        self.process: subprocess.Popen[bytes] | None = None

    async def __aenter__(self) -> "Server":
        if not SQLITE:
            try:
                await sql("postgres", f"CREATE DATABASE {self.database}")
            except OSError as problem:
                raise Failed(f"the database does not answer on port {PORT}. Run: ./dev.sh db") from problem
        migrated = await asyncio.to_thread(self.run, "migrate")
        if migrated.returncode:
            raise Failed(f"hexgame migrate fails:\n{migrated.stderr[-1500:]}")
        await self.start()
        return self

    async def start(self) -> None:
        command = [BIN / "uvicorn", "--factory", "hexgame.api.app:create_app", "--port", str(self.port)]
        self.process = subprocess.Popen(command, env=self.env, stdout=self.log.open("ab"), stderr=subprocess.STDOUT)
        async with httpx.AsyncClient() as client:
            for _ in range(300):  # longer than it ever takes, because other programs can keep the computer busy
                try:
                    if (await client.get(f"{self.url}/readyz")).status_code == 200:
                        return
                except httpx.TransportError:
                    pass
                await asyncio.sleep(0.1)
        raise Failed(f"the server does not start. The end of its log:\n{self.log.read_text()[-1500:]}")

    def kill(self) -> None:
        """As if the power went off."""
        assert self.process
        self.process.send_signal(signal.SIGKILL)
        self.process.wait()

    async def __aexit__(self, kind: type | None, problem: BaseException | None, trace: TracebackType | None) -> None:
        if self.process:
            self.process.terminate()
            try:
                self.process.wait(10)
            except subprocess.TimeoutExpired:
                self.process.kill()
        if SQLITE:
            shutil.rmtree(self.folder, ignore_errors=True)
        else:
            await sql("postgres", f"DROP DATABASE IF EXISTS {self.database} WITH (FORCE)")
        text = self.log.read_text()
        self.log.unlink()
        errors = "\n".join(
            line[:300] for line in text.splitlines() if "site-packages" not in line and "~~~" not in line
        )
        if problem is None and ("Traceback" in text or "invariant broken" in text or "bot failed" in text):
            raise Failed(f"there are errors in the log of the server:\n{errors[-2000:]}")
        if problem is not None and "Traceback" in text:
            print(f"The log of the server:\n{errors[-2000:]}")

    async def rows(self, query: str, *args: Any) -> list[Any]:
        """Write only what both databases understand."""
        if SQLITE:
            return await asyncio.to_thread(sqlite_sql, self.file, query, args)
        return await sql(self.database, query, *args)

    async def refuses(self, query: str) -> bool:
        """Whether the database does not allow this change."""
        try:
            await self.rows(query)
        except (sqlite3.IntegrityError, asyncpg.PostgresError) as problem:
            if isinstance(problem, asyncpg.PostgresSyntaxError):
                raise
            return True
        return False

    async def tables(self) -> list[str]:
        if SQLITE:
            rows = await self.rows("SELECT name FROM sqlite_master WHERE type = 'table'")
        else:
            rows = await self.rows("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")
        return [row[0] for row in rows]

    def run(self, *args: str) -> subprocess.CompletedProcess[str]:
        """The command line tool, with the database of this server."""
        return subprocess.run([BIN / "hexgame", *args], env=self.env, capture_output=True, text=True, check=False)


async def run_checks(name: str, checks: list[tuple[str, Callable[[Server], Awaitable[None]], Json]]) -> int:
    """Many checks at the same time, each with its own server and database. Numbers after the command choose some."""
    wanted = sys.argv[1:]
    chosen = [check for number, check in enumerate(checks, 1) if not wanted or str(number) in wanted]

    # One for each core. With more, the computer is so busy that the checks of times become wrong.
    free = asyncio.Semaphore(os.cpu_count() or 4)

    async def one(title: str, check: Callable[[Server], Awaitable[None]], settings: Json) -> bool:
        try:
            async with free, Server(**settings) as server:
                await check(server)
        except (Failed, httpx.HTTPError, TimeoutError, ConnectionClosed, KeyError, IndexError) as problem:
            print(f"WRONG  {title}\n         {type(problem).__name__}: {problem}")
            return False
        print(f"ok     {title}")
        return True

    results = await asyncio.gather(*(one(*check) for check in chosen))
    print(f"{name}: {sum(results)} of {len(results)} checks correct")
    return 0 if all(results) else 1


class Person:
    """A browser: it keeps its cookie."""

    def __init__(self, server: Server, name: str) -> None:
        self.server, self.name = server, name
        self.email = f"{''.join(name.split())}-{uuid.uuid4().hex[:8]}@example.org".lower()
        self.id = ""
        self.http = httpx.AsyncClient(base_url=f"{server.url}/api/v1", timeout=20)

    async def sign_in(self) -> "Person":
        """With a new profile. A check with several games uses a name again, and each name is used only once."""
        body = {"nickname": self.name, "email": self.email, "password": PASSWORD_OF_ALL}
        answer = await self.http.post("/accounts", json=body)
        if answer.status_code == 409 and answer.json()["error"]["code"] == "NICKNAME_TAKEN":
            body["nickname"] = f"{self.name.strip()} {uuid.uuid4().hex[:4]}"
            answer = await self.http.post("/accounts", json=body)
        if answer.status_code != 201:
            raise Failed(f"{self.name}: POST /accounts gives {answer.status_code}: {answer.text[:300]}")
        self.id = answer.json()["id"]
        return self

    async def do(self, method: str, path: str, body: Json | None = None, status: int | None = None) -> Any:
        """With `status`, any other status is a mistake. Otherwise every status below 400 is right."""
        answer = await self.http.request(method, path, json=body)
        if status is None and answer.status_code >= 400 or status is not None and answer.status_code != status:
            raise Failed(f"{self.name}: {method} {path} gives {answer.status_code}: {answer.text[:300]}")
        return answer.json() if answer.content else None

    async def refused(self, method: str, path: str, body: Json | None, status: int, code: str) -> None:
        answer = await self.http.request(method, path, json=body)
        content = answer.json() if answer.content else None
        got = content.get("error", {}).get("code") if isinstance(content, dict) else content
        expect(f"{self.name}: {method} {path}", (answer.status_code, got), (status, code))

    async def open(self, game: str) -> ClientConnection:
        cookies = "; ".join(f"{cookie.name}={cookie.value}" for cookie in self.http.cookies.jar)
        url = f"{self.server.url.replace('http', 'ws')}/api/v1/ws/games/{game}"
        return await connect(url, additional_headers={"Cookie": cookies}, max_size=None)
