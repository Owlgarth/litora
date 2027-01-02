"""Litora on one computer, without the development tools. One command finds the folder of the saved games, brings the
tables up to date, takes a free port, and serves the page and the game. This is what the installed version starts."""

import io
import os
import socket
import sqlite3
import sys
from contextlib import suppress
from pathlib import Path

import uvicorn

from hexgame.api.app import create_app
from hexgame.db.migrate import migrate
from hexgame.settings import get_settings

FIRST_PORT = 5757
PORTS_IN_ORDER = 20  # after them, any free one
PAGE = Path(__file__).parent.parent / "page"  # where a packaged server has the built page
SECONDS_TO_STOP = 5


def data_folder() -> Path:
    """Where each system keeps the data of a program."""
    if sys.platform == "win32":
        return Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "Litora"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "Litora"
    return Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / "litora"


def take_folder(folder: Path) -> sqlite3.Connection | None:
    """None if a server uses this folder already: two would not see the moves of each other. The folder stays taken
    as long as the connection is open, also when the program is killed."""
    lock = sqlite3.connect(folder / "lock.db", timeout=0, isolation_level=None)
    try:
        lock.execute("BEGIN EXCLUSIVE")
    except sqlite3.OperationalError:
        lock.close()
        return None
    return lock


def speak_utf8() -> None:
    """Windows gives a program that another one reads only the letters of one language. The name of a folder can have
    others, and printing it would stop the server."""
    for stream in (sys.stdout, sys.stderr):
        if isinstance(stream, io.TextIOWrapper):
            stream.reconfigure(encoding="utf-8")


def answers(port: int) -> bool:
    """Whether a program answers on this port. Some systems let a second one listen there, and then one of the two
    gets nothing."""
    with socket.socket() as probe:
        probe.settimeout(1)
        return probe.connect_ex(("127.0.0.1", port)) == 0


def listen(address: str, first: int) -> socket.socket:
    """The same port from start to start if it is free, so that an address that somebody has typed stays right."""
    for port in range(first, first + PORTS_IN_ORDER):
        if answers(port):
            continue
        try:
            return socket.create_server((address, port))
        except OSError:
            continue
    return socket.create_server((address, 0))


def network_addresses() -> list[str]:
    """Where others in the network reach this computer. There can be several, for example with a VPN."""
    found: set[str] = set()
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe, suppress(OSError):  # no way out
        probe.connect(("192.0.2.1", 9))  # sends nothing, only chooses the way out
        found.add(probe.getsockname()[0])
    with suppress(OSError):  # the computer does not know its own name
        found.update(str(info[4][0]) for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET))
    return sorted(address for address in found if not address.startswith("127."))


class Server(uvicorn.Server):
    """Says where the game is as soon as it answers: whoever has started it waits for the line with `ready:`."""

    def __init__(self, config: uvicorn.Config, lines: list[str]) -> None:
        super().__init__(config)
        self.lines = lines

    async def startup(self, sockets: list[socket.socket] | None = None) -> None:
        await super().startup(sockets=sockets)
        if self.started:
            print(*self.lines, sep="\n", flush=True)


def serve(data: Path | None, page: Path | None, port: int | None, *, lan: bool) -> int:
    speak_utf8()
    folder = (data or data_folder()).resolve()
    page = (page or PAGE).resolve()
    if not (page / "index.html").is_file():
        print(f"There is no built page in {page}. Name its folder with --page.", file=sys.stderr)
        return 1
    folder.mkdir(parents=True, exist_ok=True)
    lock = take_folder(folder)
    if lock is None:
        print(f"Litora runs already with the saved games in {folder}.", file=sys.stderr)
        return 1
    # Whatever the environment says: the saved games are this file, without testing tools and without AI bots.
    os.environ.update(SQLITE_FILE=str(folder / "litora.db"), TEST_TOOLS="false", AI_BOTS_URL="", AI_BOTS_KEY="")
    migrate(get_settings().database_url)
    listener = listen("0.0.0.0" if lan else "127.0.0.1", port or FIRST_PORT)
    taken = listener.getsockname()[1]
    lines = [f"saved games: {folder}", f"ready: http://127.0.0.1:{taken}"]
    if lan:
        lines += [f"in your network: http://{address}:{taken}" for address in network_addresses()]
    config = uvicorn.Config(
        create_app(page),
        log_level="warning",
        access_log=False,
        timeout_graceful_shutdown=SECONDS_TO_STOP,
    )
    server = Server(config, lines)
    with suppress(KeyboardInterrupt):  # Ctrl+C: everything is closed already
        server.run(sockets=[listener])
    lock.close()
    return 0 if server.started else 1
