"""Two people sign in, meet in a waiting room and change everything that can be changed there. Their profiles, friends,
invitations and played games."""

import asyncio
import json
import re
import sys
from collections.abc import Awaitable, Callable

import httpx
from server import PASSWORD_OF_ALL, Failed, Json, Person, Server, expect, run_checks
from websockets.asyncio.client import ClientConnection
from websockets.exceptions import ConnectionClosed


def seats(game: Json) -> list[str | None]:
    return [seat["name"] for seat in game["seats"]]


async def sign_in(server: Server) -> None:
    stranger = Person(server, "Nobody")
    await stranger.refused("GET", "/me", None, 401, "NOT_AUTHENTICATED")
    await stranger.do("POST", "/session", {"nickname": "Anna"}, status=422)  # a name alone is not enough any more
    anna = await Person(server, "  Anna ").sign_in()
    me = await anna.do("GET", "/me")
    expect("the name", me["nickname"], "Anna")
    row = (await server.rows("SELECT token_hash FROM auth_sessions"))[0]
    cookie = next(iter(anna.http.cookies.jar))
    expect("the cookie is not in the database", cookie.value.encode() in bytes(row["token_hash"]), False)
    expect("scripts cannot read the cookie", "HttpOnly" in cookie._rest, True)  # noqa: SLF001
    tablet = Person(server, "Tablet")
    expect("no code before it is asked for", (await anna.do("GET", "/session/device-code"))["expires_at"], None)
    unwanted = (await anna.do("POST", "/session/device-code", status=201))["code"]
    await anna.do("DELETE", "/session/device-code", status=204)
    expect("the deleted code is gone", (await anna.do("GET", "/session/device-code"))["expires_at"], None)
    await stranger.refused("POST", "/session/device", {"code": unwanted}, 409, "INVALID_CODE")
    made = await anna.do("POST", "/session/device-code", status=201)
    code = made["code"]
    expect("the length of the code", len(code), 8)
    expect("how long it works", made["seconds_left"], 120)
    expect("the code is waiting", (await anna.do("GET", "/session/device-code"))["expires_at"], made["expires_at"])
    same = await tablet.do("POST", "/session/device", {"code": f"{code[:4]}-{code[4:].lower()}"})
    expect("the tablet is the same person", same["id"], me["id"])
    expect("a used code is gone", (await anna.do("GET", "/session/device-code"))["expires_at"], None)
    await stranger.refused("POST", "/session/device", {"code": code}, 409, "INVALID_CODE")
    await anna.do("POST", "/session/device-code", status=201)
    await server.rows("UPDATE users SET device_code_expires_at = created_at")
    expect("an old code is gone", (await anna.do("GET", "/session/device-code"))["expires_at"], None)
    await tablet.do("DELETE", "/session", status=204)
    await tablet.refused("GET", "/me", None, 401, "NOT_AUTHENTICATED")
    await anna.do("GET", "/me")
    for _ in range(8):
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

    # The host paints a bot. What a person has stays theirs; two bots trade.
    free = "coral"  # a colour no seat of this proof ever takes
    painted = await anna.do("PATCH", f"{path}/seats/2/color", {"color_key": free})
    expect("the bot wears the new colour", painted["seats"][2]["color_key"], free)
    await ben.refused("PATCH", f"{path}/seats/2/color", {"color_key": free}, 403, "FORBIDDEN")
    await anna.refused(
        "PATCH", f"{path}/seats/2/color", {"color_key": painted["seats"][1]["color_key"]}, 409, "COLOR_TAKEN"
    )
    await anna.refused("PATCH", f"{path}/seats/1/color", {"color_key": free}, 409, "SEAT_TAKEN")  # a person sits there
    await anna.refused("PATCH", f"{path}/seats/3/color", {"color_key": free}, 409, "INVALID_PARAMS")  # nobody sits there
    await anna.do("PATCH", f"{path}/seats/2/color", {"color_key": "scarlet"}, status=422)
    added = await anna.do("PUT", f"{path}/seats/3", {"type": "bot", "difficulty": "easy"})
    other = added["seats"][3]["color_key"]  # the first free colour: magenta
    traded = await anna.do("PATCH", f"{path}/seats/2/color", {"color_key": other})
    expect("two bots trade colours", [traded["seats"][n]["color_key"] for n in (2, 3)], [other, free])
    expect("all colours are still different", len({seat["color_key"] for seat in traded["seats"]}), 4)
    await anna.do("POST", f"{path}/start")
    await anna.refused("PATCH", f"{path}/seats/2/color", {"color_key": free}, 409, "GAME_ALREADY_STARTED")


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
    names = ["the_bay", "four_corners", "three_large_islands", "long_shore"]
    expect("four maps", [entry["id"] for entry in maps], names)
    for entry in maps:
        text = json.dumps(entry)
        expect(f"{entry['id']} shows no terrain", [word for word in ("hills", "number", "gold") if word in text], [])
        if entry["id"] == "long_shore":
            expect("its players", entry["players"], {"min": 5, "max": 6})
            expect("its harbors", (len(set(entry["harbors"])), entry["harbors_for_three"]), (11, entry["harbors"]))
            continue
        expect(f"players of {entry['id']}", entry["players"], {"min": 3, "max": 4})
        expect(f"{entry['id']} has 9 harbors", len(entry["harbors"]), 9)
        expect(
            f"{entry['id']} has 8 of them with 3 players",
            len(set(entry["harbors_for_three"]) & set(entry["harbors"])),
            8,
        )


async def six_players(server: Server) -> None:
    """The map and the number of players always fit together, and six people can play."""
    names = ["Anna", "Ben", "Cleo", "Dora", "Emil", "Finn"]
    people = [await Person(server, name).sign_in() for name in names]
    anna = people[0]
    game = await anna.do("POST", "/games")
    path = f"/games/{game['id']}"

    def chosen(game: Json) -> tuple[object, ...]:
        return game["scenario_id"], game["player_count"], len(game["seats"])

    expect("five need the large map", chosen(await anna.do("PATCH", path, {"player_count": 5})), ("long_shore", 5, 5))
    six = await anna.do("PATCH", path, {"player_count": 6})
    expect("six play there too", chosen(six), ("long_shore", 6, 6))
    expect("the new seats are open", [seat["controller"] for seat in six["seats"][4:]], ["open", "open"])
    small = await anna.do("PATCH", path, {"scenario_id": "four_corners"})
    expect("a small map has at most four", chosen(small), ("four_corners", 4, 4))
    expect("the large one at least five", chosen(await anna.do("PATCH", path, {"scenario_id": "long_shore"}))[1], 5)
    expect("three get the first map", chosen(await anna.do("PATCH", path, {"player_count": 3})), ("the_bay", 3, 3))
    await anna.do("PATCH", path, {"player_count": 7}, status=422)
    await anna.do("PATCH", path, {"player_count": 6})
    for number in range(1, 6):
        await anna.do("PUT", f"{path}/seats/{number}", {"type": "open"})
    await people[1].do("POST", f"/games/code/{game['invite_code']}/join", {"seat": 5})
    four = await anna.do("PATCH", path, {"player_count": 4})
    expect("Ben comes along from the last seat", ("Ben" in seats(four), chosen(four)), (True, ("the_bay", 4, 4)))
    await anna.do("PATCH", path, {"player_count": 6})
    for person in people[2:]:
        await person.do("POST", f"/games/code/{game['invite_code']}/join", {})
    full = await anna.do("GET", path)
    expect("everybody has a seat", sorted(str(name) for name in seats(full)), names)
    expect("all colours are different", len({seat["color_key"] for seat in full["seats"]}), 6)
    for change in ({"player_count": 5}, {"player_count": 4}, {"scenario_id": "the_bay"}):
        await anna.refused("PATCH", path, change, 409, "GAME_FULL")
    expect("nobody is sent away", await anna.do("GET", path), full)
    await anna.do("POST", f"{path}/start")
    expect("the game runs", (await people[5].do("GET", path))["status"], "in_progress")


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
    for name in await server.tables():
        saved = [tuple(row) for row in await server.rows(f'SELECT * FROM "{name}"')]
        found = [row for row in saved if re.search("Another map|Enough!|Line 7", str(row))]
        expect(f"lines in the table {name}", len(found), 0)


async def profiles(server: Server) -> None:
    anna, nobody = Person(server, "Anna"), Person(server, "Nobody")
    anna.email = "Anna.Żółć@Example.org"
    profile = {"nickname": "Anna", "email": f"  {anna.email} ", "password": "zażółć gęślą"}
    me = await anna.do("POST", "/accounts", profile, status=201)
    expect("the email, in small letters", me["email"], "anna.żółć@example.org")
    await nobody.refused("POST", "/accounts", profile | {"email": "another@example.org"}, 409, "NICKNAME_TAKEN")
    await nobody.refused("POST", "/accounts", profile | {"nickname": " ANNA "}, 409, "NICKNAME_TAKEN")
    hidden = profile | {"nickname": "An\u200bna", "email": "another@example.org"}
    await nobody.refused("POST", "/accounts", hidden, 409, "INVALID_PARAMS")
    other = profile | {"nickname": "Somebody"}
    await nobody.refused("POST", "/accounts", other | {"nickname": "me@example.org"}, 409, "INVALID_USERNAME")
    await nobody.refused("POST", "/accounts", other | {"email": anna.email.upper()}, 409, "EMAIL_TAKEN")
    await nobody.refused("POST", "/accounts", other | {"email": "with a space@example.org"}, 409, "INVALID_EMAIL")
    await nobody.refused("POST", "/accounts", other | {"email": "not an address"}, 409, "INVALID_EMAIL")
    await nobody.do("POST", "/accounts", other | {"email": "short@example.org", "password": "1234567"}, status=422)
    expect("only one user", len(await server.rows("SELECT 1 FROM users")), 1)
    stored = (await server.rows("SELECT password_hash FROM users"))[0]["password_hash"]
    expect("the password is hashed with scrypt", (stored.startswith("scrypt$"), "gęślą" in stored), (True, False))

    right = {"email": anna.email.upper(), "password": "zażółć gęślą"}
    tablet = Person(server, "Tablet")
    expect("signing in", (await tablet.do("POST", "/session", right, status=201))["id"], me["id"])
    wrong = {"email": anna.email, "password": "not this one"}
    unknown = {"email": "nobody@example.org", "password": "not this one"}
    answers = [(await nobody.http.post("/session", json=body)) for body in (wrong, unknown)]
    expect("one answer for both", answers[0].json(), answers[1].json())
    expect("the answer", (answers[0].status_code, answers[0].json()["error"]["code"]), (409, "WRONG_LOGIN"))

    # A new password: the old one is needed, and all other devices are signed out.
    change = {"current_password": "not this one", "new_password": "another password"}
    await anna.refused("PUT", "/me/password", change, 409, "WRONG_PASSWORD")
    await anna.do("PUT", "/me/password", change | {"current_password": "zażółć gęślą"}, status=204)
    await anna.do("GET", "/me")
    await tablet.refused("GET", "/me", None, 401, "NOT_AUTHENTICATED")
    await nobody.refused("POST", "/session", right, 409, "WRONG_LOGIN")
    await tablet.do("POST", "/session", right | {"password": "another password"}, status=201)

    # Right after a device code, no old password is needed, but only once.
    phone = Person(server, "Phone")
    code = (await anna.do("POST", "/session/device-code", status=201))["code"]
    await phone.do("POST", "/session/device", {"code": code})
    expect("no old password after a code", (await phone.do("GET", "/me"))["password_needed"], False)
    await phone.do("PUT", "/me/password", {"new_password": "a third password"}, status=204)
    await phone.refused("PUT", "/me/password", {"new_password": "a fourth password"}, 409, "WRONG_PASSWORD")

    # Without any signed-in device, the command line tool helps.
    printed = server.run("device-code", anna.email)
    expect("the command works", printed.returncode, 0)
    await nobody.do("POST", "/session/device", {"code": printed.stdout.split()[0]})

    # A profile from before there were passwords keeps everything and gets an email once.
    old = await Person(server, "Olga").sign_in()
    await old.do("POST", "/games", status=201)
    await server.rows("UPDATE users SET email = NULL, password_hash = NULL WHERE nickname = 'Olga'")
    expect("no email", (await old.do("GET", "/me"))["email"], None)
    taken = {"email": anna.email, "password": "the password of Olga"}
    await old.refused("PUT", "/me/email", taken, 409, "EMAIL_TAKEN")
    added = await old.do("PUT", "/me/email", taken | {"email": "olga@example.org"})
    expect("and now with one", (added["email"], len(await old.do("GET", "/games"))), ("olga@example.org", 1))
    await old.refused("PUT", "/me/email", taken | {"email": "olga2@example.org"}, 403, "FORBIDDEN")

    # Ten wrong passwords stop one email for a while, and nobody else.
    right = {"email": anna.email, "password": "a third password"}
    for _ in range(12):  # right passwords do not count
        await nobody.do("POST", "/session", right, status=201)
    for _ in range(6):  # four wrong ones of this email are counted already
        await nobody.refused("POST", "/session", wrong, 409, "WRONG_LOGIN")
    await nobody.refused("POST", "/session", right, 429, "RATE_LIMITED")
    await nobody.do("POST", "/session", {"email": "olga@example.org", "password": "the password of Olga"}, status=201)

    log = server.log.read_text().lower()
    secret = [word for word in ("password of olga", "zażółć", "a third password", "example.org", PASSWORD_OF_ALL)]
    expect("passwords and emails in the log", [word for word in secret if word in log], [])


def _people(requests: list[Json]) -> list[Json]:
    """Without the time, which is different in each run."""
    return [{"user_id": one["user_id"], "nickname": one["nickname"]} for one in requests]


async def friends(server: Server) -> None:
    anna, ben = await Person(server, "Anna").sign_in(), await Person(server, "Ben").sign_in()
    cleo = await Person(server, "Cleo").sign_in()
    await anna.refused("POST", "/friends", {"user_id": ben.id}, 404, "NOT_FOUND")  # they have never met
    game = await anna.do("POST", "/games")
    seen = await ben.do("POST", f"/games/code/{game['invite_code']}/join", {})
    expect("the room says who is who", [seat["user_id"] for seat in seen["seats"][:2]], [anna.id, ben.id])
    await anna.refused("POST", "/friends", {"user_id": anna.id}, 404, "NOT_FOUND")
    await cleo.refused("POST", "/friends", {"user_id": ben.id}, 404, "NOT_FOUND")
    await anna.do("POST", "/friends", {"user_id": ben.id}, status=204)
    await anna.do("POST", "/friends", {"user_id": ben.id}, status=204)  # twice is once
    expect("Anna waits", (await anna.do("GET", "/social"))["sent"], [ben.id])
    asked = await ben.do("GET", "/social")
    expect("Ben is asked", _people(asked["requests"]), [{"user_id": anna.id, "nickname": "Anna"}])
    expect("no emails", anna.email in json.dumps(asked) or anna.email in json.dumps(seen), False)
    await anna.refused("PUT", f"/friends/{ben.id}", None, 404, "NOT_FOUND")  # only Ben can say yes
    await cleo.refused("PUT", f"/friends/{anna.id}", None, 404, "NOT_FOUND")
    await ben.do("PUT", f"/friends/{anna.id}", status=204)
    await ben.do("PUT", f"/friends/{anna.id}", status=204)  # a second yes tells nobody anything
    told = (await anna.do("GET", "/social"))["notices"]
    expect("Anna is told", [(one["kind"], one["nickname"]) for one in told], [("friend_accepted", "Ben")])
    expect("Ben is not", (await ben.do("GET", "/social"))["notices"], [])
    await ben.do("DELETE", f"/notifications/{told[0]['id']}", status=204)  # not his to put away
    expect("it stays", len((await anna.do("GET", "/social"))["notices"]), 1)
    await anna.do("DELETE", f"/notifications/{told[0]['id']}", status=204)
    expect("put away", (await anna.do("GET", "/social"))["notices"], [])
    for person, other in ((anna, ben), (ben, anna)):
        circle = await person.do("GET", "/social")
        expect(f"{person.name} has a friend", [one["user_id"] for one in circle["friends"]], [other.id])
        expect("and nothing open", (circle["requests"], circle["sent"]), ([], []))
    await ben.do("DELETE", f"/friends/{anna.id}", status=204)
    expect("both have no friend", (await anna.do("GET", "/social"))["friends"], [])
    await anna.do("POST", "/friends", {"user_id": ben.id}, status=204)
    await ben.do("POST", "/friends", {"user_id": anna.id}, status=204)  # asking back is a yes
    expect("friends again", len((await anna.do("GET", "/social"))["friends"]), 1)

    # By name: no room and no game is needed, only the whole name.
    eve = await Person(server, "Eve  Żółć").sign_in()
    await anna.refused("POST", "/friends/by-name", {"nickname": "Eve"}, 409, "UNKNOWN_NICKNAME")
    await anna.refused("POST", "/friends/by-name", {"nickname": "anna"}, 409, "OWN_NICKNAME")
    asked = await anna.do("POST", "/friends/by-name", {"nickname": " eve żółć "})
    expect("who was asked", asked, {"user_id": eve.id, "nickname": "Eve Żółć", "friends": False})
    waiting = (await eve.do("GET", "/social"))["requests"]
    expect("Eve is asked", _people(waiting), [{"user_id": anna.id, "nickname": "Anna"}])
    back = await eve.do("POST", "/friends/by-name", {"nickname": "ANNA"})
    expect("asking back is a yes", back["friends"], True)
    told = (await anna.do("GET", "/social"))["notices"]
    expect("who asked first is told", [one["nickname"] for one in told], ["Eve Żółć", "Ben"])
    await anna.do("DELETE", f"/friends/{eve.id}", status=204)
    told = (await anna.do("GET", "/social"))["notices"]
    expect("no news of somebody removed", [one["nickname"] for one in told], ["Ben"])
    await anna.do("POST", "/friends/by-name", {"nickname": "Eve Żółć"})
    await eve.do("PUT", f"/friends/{anna.id}", status=204)
    expect("two friends", len((await anna.do("GET", "/social"))["friends"]), 2)
    for _ in range(16):  # four of Anna's twenty are used
        await anna.do("POST", "/friends/by-name", {"nickname": "Ben"})
    await anna.refused("POST", "/friends/by-name", {"nickname": "Ben"}, 429, "RATE_LIMITED")


async def _friends_in_a_room(server: Server) -> tuple[Person, Person]:
    anna, ben = await Person(server, "Anna").sign_in(), await Person(server, "Ben").sign_in()
    game = await anna.do("POST", "/games")
    await ben.do("POST", f"/games/code/{game['invite_code']}/join", {})
    await anna.do("POST", "/friends", {"user_id": ben.id}, status=204)
    await ben.do("PUT", f"/friends/{anna.id}", status=204)
    await ben.do("POST", f"/games/{game['id']}/leave", status=204)
    await anna.do("POST", f"/games/{game['id']}/leave", status=204)
    return anna, ben


async def invitations(server: Server) -> None:
    anna, ben = await _friends_in_a_room(server)
    cleo = await Person(server, "Cleo").sign_in()
    game = await anna.do("POST", "/games")
    path = f"/games/{game['id']}"
    page = await anna.open(game["id"])

    async def in_the_room(wanted: list[Json]) -> None:
        """Until the page of the host shows these invitations."""
        while True:
            message = json.loads(await asyncio.wait_for(page.recv(), 5))
            if message["type"] == "lobby" and message["invites"] == wanted:
                return

    async def mine() -> list[Json]:
        found: list[Json] = (await ben.do("GET", "/social"))["invites"]
        return [{key: value for key, value in one.items() if key != "seconds_ago"} for one in found]

    open_one, declined = {"user_id": ben.id, "declined": False}, {"user_id": ben.id, "declined": True}
    await anna.refused("POST", f"{path}/invites", {"user_id": cleo.id}, 404, "NOT_FOUND")  # not a friend
    await cleo.refused("POST", f"{path}/invites", {"user_id": ben.id}, 403, "NOT_IN_GAME")
    await ben.refused("POST", f"{path}/invites/me/accept", None, 409, "INVITE_GONE")  # never asked
    await anna.do("POST", f"{path}/invites", {"user_id": ben.id}, status=204)
    await in_the_room([open_one])
    wanted = {"game_id": game["id"], "from_name": "Anna", "scenario_id": "the_bay", "vp_target": 15, "open_seats": 1}
    expect("Ben sees it", await mine(), [wanted])
    await ben.do("DELETE", f"{path}/invites/me", status=204)
    await in_the_room([declined])
    expect("declined", await mine(), [])
    await ben.refused("POST", f"{path}/invites/me/accept", None, 409, "INVITE_GONE")
    await anna.do("POST", f"{path}/invites", {"user_id": ben.id}, status=204)
    expect("asked again", len(await mine()), 1)

    # The last seat goes to a bot: the invitation is gone, and stays gone when the seat is open again.
    await anna.do("PUT", f"{path}/seats/1", {"type": "bot"})
    await in_the_room([])
    expect("no seat", await mine(), [])
    await anna.refused("POST", f"{path}/invites", {"user_id": ben.id}, 409, "GAME_FULL")
    await anna.do("PUT", f"{path}/seats/1", {"type": "open"})
    expect("it does not come back", await mine(), [])

    await anna.do("POST", f"{path}/invites", {"user_id": ben.id}, status=204)
    joined = await ben.do("POST", f"{path}/invites/me/accept")
    expect("Ben sits there", (seats(joined)[1], await mine()), ("Ben", []))
    await anna.do("POST", f"{path}/invites", {"user_id": ben.id}, status=204)  # who is there needs none
    expect("and gets none", await mine(), [])
    await page.close()

    # The start and the end of a room take the invitations with them. The end of the friendship too.
    await ben.do("POST", f"{path}/leave", status=204)
    await anna.do("POST", f"{path}/invites", {"user_id": ben.id}, status=204)
    await anna.do("PUT", f"{path}/seats/1", {"type": "bot"})
    await anna.do("POST", f"{path}/start")
    expect("after the start", await mine(), [])
    other = await anna.do("POST", "/games")
    await anna.do("POST", f"/games/{other['id']}/invites", {"user_id": ben.id}, status=204)
    await anna.do("POST", f"/games/{other['id']}/leave", status=204)
    expect("after the room is gone", await mine(), [])
    third = await anna.do("POST", "/games")
    await anna.do("POST", f"/games/{third['id']}/invites", {"user_id": ben.id}, status=204)
    await anna.do("DELETE", f"/friends/{ben.id}", status=204)
    expect("after the friendship", await mine(), [])
    expect("no invitation is left", len(await server.rows("SELECT 1 FROM invites")), 0)


async def history(server: Server) -> None:
    anna, ben = await Person(server, "Anna").sign_in(), await Person(server, "Ben").sign_in()
    game = await anna.do("POST", "/games")
    path = f"/games/{game['id']}"
    await ben.do("POST", f"/games/code/{game['invite_code']}/join", {})
    await anna.do("POST", f"{path}/start")
    expect("a running game is not in the history", await anna.do("GET", "/history"), [])
    await anna.do("POST", f"{path}/end", status=204)
    for person in (anna, ben):
        found = await person.do("GET", "/history")
        expect(f"{person.name} has played one game", [one["id"] for one in found], [game["id"]])
        players = found[0]["players"]
        expect(
            "with all players",
            sorted(player["name"] for player in players),
            sorted(seats(await person.do("GET", path))),
        )
        expect("only one is me", [player["user_id"] for player in players if player["you"]], [person.id])
        expect("ended early", (found[0]["winner"], found[0]["scenario_id"]), (False, "the_bay"))
        expect(
            "places by points", [player["place"] for player in players], sorted(player["place"] for player in players)
        )
        expect("bots have no user", len([player for player in players if player["user_id"] is None]), 2)
    expect("and no email", anna.email in json.dumps(await ben.do("GET", "/history")), False)
    expect("somebody else has none", await (await Person(server, "Cleo").sign_in()).do("GET", "/history"), [])


CHECKS: list[tuple[str, Callable[[Server], Awaitable[None]], Json]] = [
    ("1 signing in, and a second device", sign_in, {}),
    ("2 a new lobby and joining it", first_lobby, {}),
    ("3 seats, colours and bots", seats_and_colors, {}),
    ("4 maps and options, only for the host", options, {}),
    ("5 leaving", leaving, {}),
    ("6 everybody sees changes at once", live_lobby, {}),
    ("7 the chat: who reads and writes, and what stays", talk, {}),
    ("8 profiles: signing up and in, passwords, and what stays secret", profiles, {}),
    ("9 friends", friends, {}),
    ("10 invitations", invitations, {}),
    ("11 the played games", history, {}),
    ("12 five and six players", six_players, {}),
]


if __name__ == "__main__":
    sys.exit(asyncio.run(run_checks("lobby", CHECKS)))
