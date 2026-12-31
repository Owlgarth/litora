"""Play the tutorial through the server, lesson by lesson, as somebody does who follows it. And some who do not."""

import asyncio
import json
import sys
from collections.abc import Awaitable, Callable
from pathlib import Path

from live_play import Player
from server import Failed, Json, Person, Server, expect, run_checks

TEXTS = Path(__file__).parent.parent / "frontend" / "src" / "i18n" / "en" / "tutorial.json"
VICTORY = 15
# Something that the rules allow at the first move of the second part, but that is not what the lesson asks for.
OTHER_MOVES: tuple[Json, ...] = (
    {"kind": "end_turn"},
    {"kind": "build_road", "edge": "e:0:0:NW"},
    {"kind": "bank_trade", "give": {"lumber": 3}, "receive": {"wool": 1}},
)


async def begin(server: Server) -> tuple[Player, list[Json]]:
    person = await Person(server, "Newcomer").sign_in()
    lessons = await person.do("GET", "/tutorial/lessons")
    game = await person.do("POST", "/tutorial/games", status=201)
    expect("it is a tutorial and no test game", (game["is_tutorial"], game["is_test"]), (True, False))
    return await Player(person, game["id"], 0).connect(), lessons


async def follow(player: Player, lessons: list[Json]) -> None:
    """Do what the lessons say. In between, the bots move by themselves."""
    for lesson in lessons:
        while player.seq < lesson["seq"]:
            await player.receive(30)
        expect(f"the position of {lesson['name']}", player.seq, lesson["seq"])
        if lesson["command"]:
            result = await player.send(lesson["command"])
            expect(f"the move of {lesson['name']}", result["ok"], True)


async def whole(server: Server) -> None:
    player, lessons = await begin(server)
    await follow(player, lessons)
    expect("the end", player.view["meta"]["phase"], "GAME_OVER")
    expect("my points", player.view["players"][0]["vp"], VICTORY)
    expect("no list shows it", await player.person.do("GET", "/games"), [])
    checked = await asyncio.to_thread(server.run, "check-game", player.game)
    expect("the saved moves lead to the same position", checked.returncode, 0)


async def other_moves(server: Server) -> None:
    player, lessons = await begin(server)
    until = next(i for i, lesson in enumerate(lessons) if lesson["name"] == "road")
    await follow(player, lessons[:until])
    before = json.dumps(player.view)
    for command in OTHER_MOVES:
        result = await player.send(command)
        expect(f"{command['kind']} is refused", (result.get("error") or {}).get("code"), "TUTORIAL_OTHER_MOVE")
    expect("nothing has changed", json.dumps(player.view), before)
    await follow(player, lessons[until : until + 2])


async def restart(server: Server) -> None:
    """The dice, the bots and the lessons go on where they were."""
    player, lessons = await begin(server)
    until = next(i for i, lesson in enumerate(lessons) if lesson["name"] == "rampart")
    await follow(player, lessons[:until])
    server.kill()
    await server.start()
    await player.connect()
    await follow(player, lessons[until:])
    expect("the end", player.view["meta"]["phase"], "GAME_OVER")


async def texts(server: Server) -> None:
    person = await Person(server, "Reader").sign_in()
    lessons = [lesson["name"] for lesson in await person.do("GET", "/tutorial/lessons")]
    written = json.loads(TEXTS.read_text(encoding="utf-8"))["lesson"]
    if len(set(lessons)) != len(lessons):
        raise Failed("two lessons have the same name")
    expect("every lesson has a text, and every text a lesson", sorted(written), sorted(lessons))


CHECKS: list[tuple[str, Callable[[Server], Awaitable[None]], Json]] = [
    ("1 from the first lesson to the victory", whole, {"TEST_TOOLS": "false"}),
    ("2 only the move of the lesson is possible", other_moves, {}),
    ("3 it goes on after a crash", restart, {}),
    ("4 every lesson has a text", texts, {}),
]


if __name__ == "__main__":
    sys.exit(asyncio.run(run_checks("tutorial", CHECKS)))
