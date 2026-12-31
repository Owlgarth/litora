"""Two people sign in, meet in a waiting room and change everything that can be changed there."""

import asyncio
import json
import sys
from collections.abc import Awaitable, Callable

import httpx
from server import Failed, Json, Person, Server, expect, run_checks
from websockets.asyncio.client import ClientConnection
from websockets.exceptions import ConnectionClosed


def seats(game: Json) -> list[str | None]:
    return [seat["name"] for seat in game["seats"]]


async def sign_in(server: Server) -> None:
    stranger = Person(server, "Nobody")
    await stranger.refused("GET", "/me", None, 401, "NOT_AUTHENTICATED")
    await stranger.do("POST", "/session", {"nickname": "x"}, status=422)
    anna = await Person(server, "  Anna ").sign_in()
    me = await anna.do("GET", "/me")
    expect("the name", me["nickname"], "Anna")
    row = (await server.rows("SELECT token_hash FROM auth_sessions"))[0]
    cookie = next(iter(anna.http.cookies.jar))
    expect("the cookie is not in the database", cookie.value.encode() in bytes(row["token_hash"]), False)
    expect("scripts cannot read the cookie", "HttpOnly" in cookie._rest, True)  # noqa: SLF001
    tablet = Person(server, "Tablet")
    code = (await anna.do("POST", "/session/device-code", status=201))["code"]
    expect("the length of the code", len(code), 8)
    same = await tablet.do("POST", "/session/device", {"code": f"{code[:4]}-{code[4:].lower()}"})
    expect("the tablet is the same person", same["id"], me["id"])
    await stranger.refused("POST", "/session/device", {"code": code}, 409, "INVALID_CODE")
    await tablet.do("DELETE", "/session", status=204)
    await tablet.refused("GET", "/me", None, 401, "NOT_AUTHENTICATED")
    await anna.do("GET", "/me")
    for _ in range(9):
        await stranger.refused("POST", "/session/device", {"code": "WRONGCOD"}, 409, "INVALID_CODE")
    await stranger.refused("POST", "/session/device", {"code": "WRONGCOD"}, 429, "RATE_LIMITED")
    async with httpx.AsyncClient(cookies=anna.http.cookies) as other_page:
        answer = await other_page.post(f"{server.url}/api/v1/games", headers={"Origin": "http://evil.example"})
        expect("a request from another web page", answer.status_code, 403)


async def first_lobby(server: Server) -> None:
    anna, ben = await Person(server, "Anna").sign_in(), await Person(server, "Ben").sign_in()
    game = await anna.do("POST", "/games", status=201)
    path = f"/games/{game['id']}"
    expect("a new lobby", [seat["controller"] for seat in game["seats"]], ["human", "open", "bot", "bot"])
    expect("map and target", (game["scenario_id"], game["vp_target"], game["can_start"]), ("the_bay", 15, False))
    await ben.refused("GET", path, None, 403, "NOT_IN_GAME")
    await ben.refused("POST", "/games/code/ZZZZZZ/join", {}, 409, "INVALID_CODE")
    joined = await ben.do("POST", f"/games/code/{game['invite_code'].lower()}/join", {})
    expect("Ben sits on seat 1", seats(joined)[:2], ["Anna", "Ben"])
    expect("joining twice", seats(await ben.do("POST", f"/games/code/{game['invite_code']}/join", {})), seats(joined))
    expect("all colours are different", len({seat["color_key"] for seat in joined["seats"]}), 4)
    expect("now it can start", joined["can_start"], True)
    full = await Person(server, "Cleo").sign_in()
    await full.refused("POST", f"/games/code/{game['invite_code']}/join", {}, 409, "GAME_FULL")


async def seats_and_colors(server: Server) -> None:
    anna, ben = await Person(server, "Anna").sign_in(), await Person(server, "Ben").sign_in()
    game = await anna.do("POST", "/games")
    path = f"/games/{game['id']}"
    await ben.do("POST", f"/games/code/{game['invite_code']}/join", {})
    await ben.refused("PUT", f"{path}/seats/2", {"type": "open"}, 403, "FORBIDDEN")
    await anna.do("PUT", f"{path}/seats/3", {"type": "open"})
    moved = await ben.do("PATCH", f"{path}/seats/me", {"seat": 3})
    expect("Ben moves to seat 3", (moved["seats"][1]["controller"], seats(moved)[3]), ("open", "Ben"))
    back = await ben.do("PATCH", f"{path}/seats/me", {"seat": 1})
    expect("and back to seat 1", (seats(back)[1], back["seats"][3]["controller"]), ("Ben", "open"))
    await ben.refused("PATCH", f"{path}/seats/me", {"seat": 0}, 409, "SEAT_TAKEN")
    await ben.refused("PATCH", f"{path}/seats/me", {"color_key": back["seats"][0]["color_key"]}, 409, "COLOR_TAKEN")
    bot_color, old = back["seats"][2]["color_key"], back["seats"][1]["color_key"]
    after = await ben.do("PATCH", f"{path}/seats/me", {"color_key": bot_color})
    expect("the bot gives its colour away", [after["seats"][n]["color_key"] for n in (1, 2)], [bot_color, old])
    await ben.refused("PUT", f"{path}/seats/0", {"type": "bot"}, 403, "FORBIDDEN")
    await anna.refused("PUT", f"{path}/seats/1", {"type": "bot"}, 409, "SEAT_TAKEN")
    await ben.do("PATCH", f"{path}/seats/me", {"seat": 3})
    three = await anna.do("PATCH", path, {"player_count": 3})
    expect("with 3 seats, Ben moves to a free one", (len(three["seats"]), "Ben" in seats(three)), (3, True))
    four = await anna.do("PATCH", path, {"player_count": 4})
    expect("the fourth seat is open", four["seats"][3]["controller"], "open")


async def options(server: Server) -> None:
    anna, ben = await Person(server, "Anna").sign_in(), await Person(server, "Ben").sign_in()
    game = await anna.do("POST", "/games")
    path = f"/games/{game['id']}"
    await ben.do("POST", f"/games/code/{game['invite_code']}/join", {})
    changed = await anna.do("PATCH", path, {"scenario_id": "four_corners", "vp_target": 13})
    expect("map and target", (changed["scenario_id"], changed["vp_target"]), ("four_corners", 13))
    limits = {"turn_timeout_s": 180, "decision_timeout_s": None, "trade_wait_s": 45}
    expect("time limits", (await anna.do("PATCH", path, {"timers": limits}))["timers"], limits)
    await anna.do("PATCH", path, {"timers": {"turn_timeout_s": 60}}, status=422)
    await anna.do("PATCH", path, {"secret": 1}, status=422)
    await anna.do("PUT", f"{path}/seats/2", {"type": "open"})
    before = await anna.do("GET", path)
    not_for_guests: list[tuple[str, str, Json | None]] = [
        ("PATCH", path, {"vp_target": 12}),
        ("PATCH", path, {"scenario_id": "the_bay"}),
        ("PATCH", path, {"player_count": 3}),
        ("PATCH", path, {"timers": {"turn_timeout_s": 300}}),
        ("PATCH", f"{path}/bots", {"speed": "fast"}),
        ("PUT", f"{path}/seats/2", {"type": "bot", "difficulty": "medium"}),
        ("PUT", f"{path}/seats/3", {"type": "open"}),
        ("POST", f"{path}/start", None),
    ]
    for method, place, body in not_for_guests:
        await ben.refused(method, place, body, 403, "FORBIDDEN")
    expect("a guest has changed nothing", await anna.do("GET", path), before)
    maps = await anna.do("GET", "/scenarios")
    expect("three maps", [entry["id"] for entry in maps], ["the_bay", "four_corners", "three_large_islands"])
    for entry in maps:
        text = json.dumps(entry)
        expect(f"{entry['id']} shows no terrain", [word for word in ("hills", "number", "gold") if word in text], [])
        expect(f"{entry['id']} has 9 harbors", len(entry["harbors"]), 9)
        expect(f"{entry['id']} has 8 of them with 3 players", len(set(entry["harbors_for_three"]) & set(entry["harbors"])), 8)


async def leaving(server: Server) -> None:
    anna, ben = await Person(server, "Anna").sign_in(), await Person(server, "Ben").sign_in()
    game = await anna.do("POST", "/games")
    path = f"/games/{game['id']}"
    await ben.do("POST", f"/games/code/{game['invite_code']}/join", {})
    await anna.do("POST", f"{path}/leave", status=204)
    left = await ben.do("GET", path)
    expect("Ben is the host now", (left["you_are_host"], left["seats"][0]["controller"]), (True, "open"))
    expect("Anna has no games", await anna.do("GET", "/games"), [])
    await ben.do("POST", f"{path}/leave", status=204)
    await ben.refused("GET", path, None, 404, "NOT_FOUND")


async def live_lobby(server: Server) -> None:
    anna, ben = await Person(server, "Anna").sign_in(), await Person(server, "Ben").sign_in()
    game = await anna.do("POST", "/games")

    async def newest(page: object) -> Json:
        return json.loads(await asyncio.wait_for(page.recv(), 5))["lobby"]  # type: ignore[attr-defined]

    page = await anna.open(game["id"])
    expect("the first picture", seats(await newest(page))[0], "Anna")
    await ben.do("POST", f"/games/code/{game['invite_code']}/join", {})
    seen = await newest(page)
    expect("Anna sees Ben, who has no page open yet", (seats(seen)[1], seen["seats"][1]["online"]), ("Ben", False))
    second = await ben.open(game["id"])
    await newest(second)
    expect("Ben is online", (await newest(page))["seats"][1]["online"], True)
    await second.close()
    expect("Ben is gone", (await newest(page))["seats"][1]["online"], False)
    stranger = await (await Person(server, "Cleo").sign_in()).open(game["id"])
    try:
        await asyncio.wait_for(stranger.recv(), 5)
        raise Failed("a stranger sees the lobby")
    except ConnectionClosed as closed:
        expect("a stranger is sent away", closed.rcvd and closed.rcvd.code, 4403)
    await page.close()


async def talk(server: Server) -> None:
    anna, ben = await Person(server, "Anna").sign_in(), await Person(server, "Ben").sign_in()
    game = await anna.do("POST", "/games")
    path, code = f"/games/{game['id']}", game["invite_code"]

    async def read(page: ClientConnection, count: int) -> list[Json]:
        """The lines, as soon as there are so many."""
        while True:
            message = json.loads(await asyncio.wait_for(page.recv(), 5))
            if message["type"] == "lobby" and len(message["talk"]) >= count:
                lines: list[Json] = message["talk"]
                return lines

    async def reload(person: Person, count: int) -> list[Json]:
        page = await person.open(game["id"])
        lines = await read(page, count)
        await page.close()
        return lines

    def short(line: Json) -> tuple[object, ...]:
        return line["name"], line["seat"], line["you"], line["text"]

    # A guest writes, and the host reads it at once.
    hosts_page = await anna.open(game["id"])
    await ben.refused("POST", f"{path}/talk", {"text": "Let me in"}, 403, "NOT_IN_GAME")
    await ben.do("POST", f"/games/code/{code}/join", {})
    await ben.do("POST", f"{path}/talk", {"text": "  <b>Another map</b>,\n please\u0000! "}, status=204)
    text = "<b>Another map</b>, please !"
    expect("Anna reads it", [short(line) for line in await read(hosts_page, 1)], [("Ben", 1, False, text)])
    expect("Ben reads it too", short((await reload(ben, 1))[0]), ("Ben", 1, True, text))
    await ben.refused("POST", f"{path}/talk", {"text": " \n "}, 409, "INVALID_PARAMS")
    await ben.do("POST", f"{path}/talk", {"text": "x" * 301}, status=422)

    # Nobody else can read or write.
    cleo, nobody = await Person(server, "Cleo").sign_in(), Person(server, "Nobody")
    await cleo.refused("POST", f"{path}/talk", {"text": "Hello"}, 403, "NOT_IN_GAME")
    await nobody.refused("POST", f"{path}/talk", {"text": "Hello"}, 401, "NOT_AUTHENTICATED")
    for person in (cleo, nobody):
        page = await person.open(game["id"])
        try:
            raise Failed(f"{person.name} gets {await asyncio.wait_for(page.recv(), 5)!r}")
        except ConnectionClosed as closed:
            expect(f"{person.name} is sent away", closed.rcvd and closed.rcvd.code, 4403)

    # A line stays with its writer: on another seat, after leaving, and after coming back.
    await anna.do("PUT", f"{path}/seats/3", {"type": "open"})
    await ben.do("PATCH", f"{path}/seats/me", {"seat": 3})
    expect("Ben on another seat", short((await reload(anna, 1))[0]), ("Ben", 3, False, text))
    await ben.do("POST", f"{path}/leave", status=204)
    expect("Ben has left", short((await reload(anna, 1))[0]), ("Ben", None, False, text))
    await ben.refused("POST", f"{path}/talk", {"text": "One more thing"}, 403, "NOT_IN_GAME")
    await cleo.do("POST", f"/games/code/{code}/join", {})
    expect(
        "Cleo has the old seat of Ben, but not the line", short((await reload(cleo, 1))[0])[:3], ("Ben", None, False)
    )
    await ben.do("POST", f"/games/code/{code}/join", {})
    expect("Ben is back", short((await reload(ben, 1))[0]), ("Ben", 3, True, text))

    # Not too much at once, and only for the person who does it.
    for number in range(8):
        await anna.do("POST", f"{path}/talk", {"text": f"Line {number}"}, status=204)
    await anna.refused("POST", f"{path}/talk", {"text": "Line 8"}, 429, "RATE_LIMITED")
    await ben.do("POST", f"{path}/talk", {"text": "Enough!"}, status=204)
    server.kill()
    await server.start()
    order = [line["text"] for line in await reload(cleo, 10)]
    expect("the order, also after a restart", order, [text, *(f"Line {number}" for number in range(8)), "Enough!"])

    # The start deletes everything, so that nothing can reach a bot.
    await anna.do("POST", f"{path}/start")
    await anna.refused("POST", f"{path}/talk", {"text": "Too late"}, 409, "GAME_ALREADY_STARTED")
    page = await ben.open(game["id"])
    welcome = str(await asyncio.wait_for(page.recv(), 5))
    await page.close()
    expect("the game says nothing about it", ("welcome" in welcome, "Another map" in welcome), (True, False))
    for row in await server.rows("SELECT tablename FROM pg_tables WHERE schemaname = 'public'"):
        name = row["tablename"]
        found = await server.rows(f'SELECT 1 FROM "{name}" entry WHERE entry::text ~ $1', "Another map|Enough!|Line 7")
        expect(f"lines in the table {name}", len(found), 0)


CHECKS: list[tuple[str, Callable[[Server], Awaitable[None]], Json]] = [
    ("1 signing in, and a second device", sign_in, {}),
    ("2 a new lobby and joining it", first_lobby, {}),
    ("3 seats, colours and bots", seats_and_colors, {}),
    ("4 maps and options, only for the host", options, {}),
    ("5 leaving", leaving, {}),
    ("6 everybody sees changes at once", live_lobby, {}),
    ("7 the chat: who reads and writes, and what stays", talk, {}),
]


if __name__ == "__main__":
    sys.exit(asyncio.run(run_checks("lobby", CHECKS)))
