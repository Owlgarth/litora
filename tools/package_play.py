"""The packaged program, moved to a folder of its own: everything that `proof local` checks, and that it has the page,
the maps and the bots in it. Build it first: ./dev.sh package"""

import asyncio
import re
import shutil
import sys
import tempfile
from pathlib import Path

import httpx
from live_play import new_game
from local_play import CHECKS, Home, run
from package import EXECUTABLE, PROGRAM
from server import Failed, Person, expect


async def everything_inside(home: Home) -> None:
    await home.start(own_page=True)
    async with httpx.AsyncClient(base_url=home.url) as browser:
        page = (await browser.get("/")).text
        code = re.search(r'src="(/assets/[^"]+\.js)"', page)
        if code is None:
            raise Failed(f"the page has no code: {page[:300]}")
        expect("the code of the page", (await browser.get(code[1])).status_code, 200)
    for map_name in ("the_bay", "four_corners", "three_large_islands"):
        (player,) = await new_game(home, people=1, level="medium", scenario_id=map_name)  # type: ignore[arg-type]
        await player.connect()
        await player.play(lambda player=player: player.view["meta"]["turn"] >= 6)  # type: ignore[misc]
        expect(f"{map_name}: the game goes on", player.view["meta"]["turn"] >= 6, True)
        assert player.page
        await player.page.close()
    anna = await Person(home, "Tutor").sign_in()  # type: ignore[arg-type]
    await anna.do("POST", "/tutorial/games", status=201)  # its board is a file of its own
    home.stop()


async def main() -> int:
    if not EXECUTABLE.is_file():
        print(f"There is no package in {PROGRAM}. Run: ./dev.sh package")
        return 1
    # Away from the repository: it must not find anything there.
    with tempfile.TemporaryDirectory(prefix="hexgame_package_") as folder:
        moved = Path(folder) / "program"
        shutil.copytree(PROGRAM, moved, symlinks=True)
        Home.program = [str(moved / EXECUTABLE.name)]
        checks = [*CHECKS, ("the packaged program has the page, the maps and the bots in it", everything_inside)]
        return await run("package", checks)


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
