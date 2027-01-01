"""`hexgame local`, as the installed version starts it: the page and the game from one server, a SQLite file in the
folder of the user, and nothing else. The checks run one after another, because they are about ports."""

import asyncio
import os
import shutil
import socket
import subprocess
import sys
import tempfile
from collections.abc import Awaitable, Callable
from pathlib import Path
from types import TracebackType
from typing import ClassVar

import httpx
from server import BIN, Failed, Person, expect
from websockets.asyncio.client import connect
from websockets.exceptions import InvalidStatus

SOURCE = Path(__file__).parent.parent / "backend" / "src"
PAGE_FILES = {"index.html": "<title>the page</title>", "favicon.svg": "<svg/>", "assets/app-123.js": "// code"}
# What the environment of somebody could hold. The installed game has to stay without testing tools and AI bots.
HOSTILE = {"TEST_TOOLS": "true", "AI_BOTS_URL": "http://127.0.0.1:9", "AI_BOTS_KEY": "key", "SQLITE_FILE": "/nowhere"}


class Home:
    """A computer of its own: a folder for the page and the saved games, and a port to begin with."""

    program: ClassVar[list[str]] = [str(BIN / "hexgame")]  # package_play.py puts the packaged one here

    def __init__(self) -> None:
        self.folder = Path(tempfile.mkdtemp(prefix="hexgame_local_"))
        # The names of people have such letters, so their folders do too.
        self.page, self.data = self.folder / "page", self.folder / "saved games ą ї"
        (self.page / "assets").mkdir(parents=True)
        for name, text in PAGE_FILES.items():
            (self.page / name).write_text(text)
        with socket.socket() as free:
            free.bind(("127.0.0.1", 0))
            self.first_port = free.getsockname()[1]
        self.log = self.folder / "server.log"
        self.process: subprocess.Popen[bytes] | None = None
        self.url = ""
        self.said = ""  # what the command printed until it was ready

    def command(self, *args: str, own_page: bool = False) -> list[str]:
        """With `own_page`, the program takes the page that it has itself."""
        page = [] if own_page else ["--page", str(self.page)]
        return [*self.program, "local", "--data", str(self.data), *page, "--port", str(self.first_port), *args]

    def env(self) -> dict[str, str]:
        return os.environ | HOSTILE | {"PYTHONPATH": str(SOURCE), "BOT_MIN_THINK_MS": "0", "BOT_MAX_THINK_MS": "0"}

    async def start(self, *args: str, own_page: bool = False) -> None:
        self.log.write_text("")
        with self.log.open("ab") as log:
            command = self.command(*args, own_page=own_page)
            self.process = subprocess.Popen(command, env=self.env(), stdout=log, stderr=log)
        for _ in range(300):
            self.said = self.log.read_text(encoding="utf-8", errors="replace")
            if "ready: " in self.said and self.said.endswith("\n"):
                self.url = self.said.split("ready: ")[1].split()[0]
                return
            if self.process.poll() is not None:
                break
            await asyncio.sleep(0.1)
        raise Failed(f"the command does not get ready. It says:\n{self.said[-1500:]}")

    def stop(self) -> None:
        if self.process:
            self.process.terminate()
            self.process.wait(20)
            self.process = None
            log = self.log.read_text(encoding="utf-8", errors="replace")
            if "Traceback" in log:
                raise Failed(f"there are errors in the log:\n{log[-1500:]}")

    @property
    def port(self) -> int:
        return int(self.url.rsplit(":", 1)[1])

    def __enter__(self) -> Home:
        return self

    def __exit__(self, kind: type | None, problem: BaseException | None, trace: TracebackType | None) -> None:
        if self.process:
            self.process.kill()
            self.process.wait()
        shutil.rmtree(self.folder, ignore_errors=True)


async def page(home: Home) -> None:
    await home.start()
    async with httpx.AsyncClient(base_url=home.url) as browser:
        for address in ("/", "/rules", "/game/some-id", "/?join=ABC123"):
            answer = await browser.get(address)
            expect(f"{address} gives the page", (answer.status_code, answer.text), (200, PAGE_FILES["index.html"]))
            expect(f"{address} is asked about each time", answer.headers.get("cache-control"), "no-cache")
        icon = await browser.get("/favicon.svg")
        expect("a file of the page", icon.text, PAGE_FILES["favicon.svg"])
        code = await browser.get("/assets/app-123.js")
        expect("the code", (code.status_code, code.headers["content-type"].split(";")[0]), (200, "text/javascript"))
        for address in ("/assets/gone.js", "/api/v1/nothing", "/api/nothing"):
            answer = await browser.get(address)
            expect(f"{address} is missing", answer.status_code, 404)
        outside = await browser.get("/%2e%2e/saved%20games%20%C4%85%20%D1%97/litora.db")
        expect("no file outside of the page", outside.text, PAGE_FILES["index.html"])
    try:
        async with connect(home.url.replace("http", "ws") + "/nothing"):
            raise Failed("a WebSocket to a wrong address is accepted")
    except InvalidStatus:
        pass
    home.stop()


async def saved_games(home: Home) -> None:
    await home.start()
    anna = await Person(home, "Anna").sign_in()
    game = await anna.do("POST", "/games", status=201)
    async with await anna.open(game["id"]):
        home.stop()  # with somebody in the waiting room, it still ends
    expect("the file of the saved games", (home.data / "litora.db").is_file(), True)
    first = home.port
    await home.start()
    expect("the same port again", home.port, first)
    expect("still signed in", (await anna.do("GET", "/me"))["nickname"], "Anna")
    expect("the game is still there", (await anna.do("GET", f"/games/{game['id']}"))["id"], game["id"])
    home.stop()


async def ports(home: Home) -> None:
    with socket.create_server(("127.0.0.1", home.first_port)):
        await home.start()
        expect("another program has the port: the next one", home.port != home.first_port, True)
        second = subprocess.run(
            home.command(), env=home.env(), capture_output=True, encoding="utf-8", check=False, timeout=60
        )
        expect("a second server on the same saved games", second.returncode, 1)
        expect("it says why", "Litora runs already" in second.stderr, True)
        home.stop()
    await home.start()
    expect("the first port when it is free again", home.port, home.first_port)
    home.stop()


async def safety(home: Home) -> None:
    await home.start()
    async with httpx.AsyncClient(base_url=home.url) as browser:
        features = (await browser.get("/api/v1/features")).json()
        expect("no testing tools, whatever the environment says", features["test_tools"], False)
        expect("no AI bots", features["ai_bots"]["available"], False)
        testing = await browser.post("/api/v1/testing/situations/crowded_board")
        expect("the testing paths are not there", testing.status_code in (404, 405), True)
    expect("the saved games are the file of the folder", (home.data / "litora.db").is_file(), True)
    expect("alone, no address for others", "in your network" in home.said, False)
    home.stop()
    await home.start("--lan")
    # A computer without a network has no address for others: then there is nothing to try.
    for line in home.said.splitlines():
        if line.startswith("in your network: "):
            async with httpx.AsyncClient() as other:
                address = line.removeprefix("in your network: ")
                expect(f"{address} answers", (await other.get(address)).status_code, 200)
    home.stop()


CHECKS: list[tuple[str, Callable[[Home], Awaitable[None]]]] = [
    ("the server serves the page and the API on one port", page),
    ("games and sign-ins are still there after a restart, on the same port", saved_games),
    ("a taken port and a second start", ports),
    ("nothing of the development tools, and the network only when asked", safety),
]


async def run(name: str, checks: list[tuple[str, Callable[[Home], Awaitable[None]]]]) -> int:
    """One after another, each in a home of its own. Numbers after the command choose some."""
    wanted = sys.argv[1:]
    chosen = [check for number, check in enumerate(checks, 1) if not wanted or str(number) in wanted]
    correct = 0
    for title, check in chosen:
        try:
            with Home() as home:
                await check(home)
        except (Failed, httpx.HTTPError, TimeoutError, OSError, KeyError, subprocess.TimeoutExpired) as problem:
            print(f"WRONG  {title}\n         {type(problem).__name__}: {problem}")
        else:
            print(f"ok     {title}")
            correct += 1
    print(f"{name}: {correct} of {len(chosen)} checks correct")
    return 0 if correct == len(chosen) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(run("local", CHECKS)))
