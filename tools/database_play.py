"""What the database has to promise, whichever one it is: it refuses impossible things, and when many people change
something at the same moment, nothing is lost and nothing happens twice."""

import asyncio
import sys
from collections.abc import Awaitable, Callable
from pathlib import Path

from live_play import new_game
from server import PASSWORD_OF_ALL, Failed, Json, Person, Server, expect, run_checks

MIGRATIONS = Path(__file__).parent.parent / "backend" / "src" / "hexgame" / "db" / "migrations"
SQLITE_BEGINS_AT = "0008"  # earlier steps are in the first one of SQLite


def steps(folder: str) -> set[str]:
    return {path.name[:4] for path in (MIGRATIONS / folder).glob("[0-9]*.py")}


async def answers(*requests: Awaitable[object]) -> list[int]:
    """The status of each, sorted."""
    return sorted(answer.status_code for answer in await asyncio.gather(*requests))  # type: ignore[attr-defined]


async def same_steps(server: Server) -> None:
    """A change of the tables needs a step for PostgreSQL and one for SQLite."""
    wanted = {number for number in steps("versions") if number >= SQLITE_BEGINS_AT}
    expect("the steps for SQLite", sorted(steps("versions_sqlite")), sorted(wanted))


async def guards(server: Server) -> None:
    anna = await Person(server, "Anna").sign_in()
    game = await anna.do("POST", "/games")
    await anna.do("PUT", f"/games/{game['id']}/seats/1", {"type": "bot"})
    await anna.do("POST", f"/games/{game['id']}/start")
    await anna.do("POST", "/games")  # and a waiting room
    # Two with names that are not English, and a request between them.
    lucja = await Person(server, "Łucja").sign_in()
    await Person(server, "Богдан").sign_in()
    await lucja.do("POST", "/friends/by-name", {"nickname": "БОГДАН"})
    impossible = {
        "a change of a move": "UPDATE moves SET turn_no = turn_no",
        "a change of an event": "UPDATE events SET step = step",
        "a change of a snapshot": "UPDATE snapshots SET seq = seq",
        "the end of a started game": "DELETE FROM games WHERE started_at IS NOT NULL",
        "a game without its host": "DELETE FROM users",
        "two seats of one colour": "UPDATE game_seats SET color_key = 'navy' WHERE seat IN (0, 2)",
        "one person on two seats": "UPDATE game_seats SET controller = 'human', bot_difficulty = NULL, "
        "user_id = (SELECT host_user_id FROM games LIMIT 1) WHERE seat = 2",
        "a bot without a level": "UPDATE game_seats SET bot_difficulty = NULL WHERE controller = 'bot'",
        "an effort for a bot that is no AI bot": "UPDATE game_seats SET bot_effort = 'low' WHERE controller = 'bot'",
        "an AI bot without an effort": "UPDATE game_seats SET bot_difficulty = 'ai' WHERE controller = 'bot'",
        "an unknown effort": "UPDATE game_seats SET bot_difficulty = 'ai', bot_effort = 'huge' "
        "WHERE controller = 'bot'",
        "a seventh seat": "UPDATE game_seats SET seat = 6 WHERE seat = 3",
        "a seat below the first": "UPDATE game_seats SET seat = -1 WHERE seat = 3",
        "a game for seven": "UPDATE games SET player_count = 7",
        "a game for two": "UPDATE games SET player_count = 2",
        "a winner without a seat": "UPDATE games SET winner_seat = 6",
        "an unknown status": "UPDATE games SET status = 'sleeping'",
        "a running game that never started": "UPDATE games SET status = 'in_progress' WHERE started_at IS NULL",
        "a nickname of one letter": "UPDATE users SET nickname = 'A'",
        "one name twice, capital letters aside": "UPDATE users SET nickname = 'ŁUCJA' WHERE nickname = 'Богдан'",
        "one email twice": "UPDATE users SET email = 'one@example.org'",
        "an email without a password": "UPDATE users SET password_hash = NULL",
        "a friendship with oneself": "INSERT INTO friendships (requester_id, addressee_id) "
        "SELECT id, id FROM users WHERE nickname = 'Anna'",
        "a second request between two people": "INSERT INTO friendships (requester_id, addressee_id) "
        "SELECT addressee_id, requester_id FROM friendships",
    }
    count = "SELECT (SELECT count(*) FROM games), (SELECT count(*) FROM moves), (SELECT count(*) FROM events)"
    before = tuple((await server.rows(count))[0])
    allowed = [what for what, query in impossible.items() if not await server.refuses(query)]
    expect("impossible things that the database allows", allowed, [])
    expect("and nothing has changed", tuple((await server.rows(count))[0]), before)

    await server.rows("DELETE FROM games WHERE started_at IS NULL")
    seats = "SELECT count(*) FROM game_seats"
    expect("a waiting room goes with its seats", (await server.rows(seats))[0][0], 4)


async def many_join(server: Server) -> None:
    host = await Person(server, "Host").sign_in()
    for number in range(3):
        game = await host.do("POST", "/games")
        path = f"/games/{game['id']}"
        for seat in (2, 3):
            await host.do("PUT", f"{path}/seats/{seat}", {"type": "open"})
        guests = [await Person(server, f"Guest {number}{n}").sign_in() for n in range(8)]
        join = f"/games/code/{game['invite_code']}/join"
        found = await asyncio.gather(*(guest.http.post(join, json={}) for guest in guests))
        expect("who gets a seat", sorted(answer.status_code for answer in found), [200] * 3 + [409] * 5)
        after = await host.do("GET", path)
        seated = sorted(seat["name"] for seat in after["seats"][1:])
        welcome = sorted(guest.name for guest, answer in zip(guests, found, strict=True) if answer.status_code == 200)
        expect("everybody who got a seat sits there", seated, welcome)
        expect("all colours are different", len({seat["color_key"] for seat in after["seats"]}), 4)


async def one_code(server: Server) -> None:
    anna = await Person(server, "Anna").sign_in()
    for number in range(2):  # more would be more wrong codes than the server accepts
        code = (await anna.do("POST", "/session/device-code", status=201))["code"]
        devices = [Person(server, f"Device {number}{n}") for n in range(5)]
        found = await answers(*(device.http.post("/session/device", json={"code": code}) for device in devices))
        expect("a code works once", found, [200] + [409] * 4)
    expect("signed-in browsers", (await server.rows("SELECT count(*) FROM auth_sessions"))[0][0], 3)


async def one_start(server: Server) -> None:
    anna = await Person(server, "Anna").sign_in()
    for number in range(3):
        game = await anna.do("POST", "/games")
        path = f"/games/{game['id']}"
        await anna.do("PUT", f"{path}/seats/1", {"type": "bot"})
        found = await answers(*(anna.http.post(f"{path}/start") for _ in range(5)))
        expect("the game starts once", found, [200] + [409] * 4)
        expect("first moves", (await server.rows("SELECT count(*) FROM moves"))[0][0], number + 1)


async def many_changes(server: Server) -> None:
    """The settings of one kind are saved together. Whoever saves must not bring back what another one has changed."""
    anna = await Person(server, "Anna").sign_in()
    for _ in range(5):
        game = await anna.do("POST", "/games")
        path = f"/games/{game['id']}"
        await asyncio.gather(
            anna.do("PATCH", path, {"timers": {"turn_timeout_s": 300}}),
            anna.do("PATCH", path, {"timers": {"decision_timeout_s": 180}}),
            anna.do("PATCH", f"{path}/bots", {"trade_wait_s": 45}),
            anna.do("PATCH", f"{path}/bots", {"speed": "fast"}),
            anna.do("PATCH", f"{path}/bots", {"offers_per_turn": 1}),
            anna.do("PATCH", path, {"vp_target": 13}),
            anna.do("PATCH", path, {"player_count": 3}),
        )
        after = await anna.do("GET", path)
        limits = {"turn_timeout_s": 300, "decision_timeout_s": 180, "trade_wait_s": 45}
        expect("the time limits", after["timers"], limits)
        expect("the bots", (after["bots"]["speed"], after["bots"]["offers_per_turn"]), ("fast", 1))
        expect("target and seats", (after["vp_target"], len(after["seats"])), (13, 3))


async def many_games(server: Server) -> None:
    """Games that run at the same time save at the same time, while other pages ask."""
    games = [(await new_game(server, 1))[0] for _ in range(4)]
    await asyncio.gather(*(player.connect() for player in games))
    playing = True

    async def ask() -> None:
        while playing:
            await asyncio.gather(*(player.person.do("GET", "/games") for player in games))

    asking = asyncio.create_task(ask())
    try:
        await asyncio.gather(*(p.play(lambda p=p: p.view["meta"]["turn"] >= 8) for p in games))  # type: ignore[misc]
    finally:
        playing = False
        await asking
    for player in games:
        checked = await asyncio.to_thread(server.run, "check-game", player.game)
        if checked.returncode:
            raise Failed(f"hexgame check-game: {checked.stdout[-500:]}{checked.stderr[-500:]}")
    failed = await server.rows("SELECT count(*) FROM rejected_commands")
    expect("refused moves", failed[0][0], 0)


async def one_name(server: Server) -> None:
    """A name and an email are each used once, also when many take them at the same moment."""

    async def sign_up(names: list[str], emails: list[str]) -> list[str]:
        people = [Person(server, name) for name in names]
        bodies = [
            {"nickname": name, "email": email, "password": PASSWORD_OF_ALL}
            for name, email in zip(names, emails, strict=True)
        ]
        found = await asyncio.gather(*(p.http.post("/accounts", json=b) for p, b in zip(people, bodies, strict=True)))
        return sorted("made" if answer.status_code == 201 else answer.json()["error"]["code"] for answer in found)

    names = ["Ірина", "ірина", "ІРИНА", "іРИНА", "Ірина"]
    found = await sign_up(names, [f"{number}@example.org" for number in range(5)])
    expect("one name", found, ["NICKNAME_TAKEN"] * 4 + ["made"])
    found = await sign_up([f"Person {number}" for number in range(5)], ["same@example.org"] * 5)
    expect("one email", found, ["EMAIL_TAKEN"] * 4 + ["made"])
    expect("profiles", (await server.rows("SELECT count(*) FROM users"))[0][0], 2)


async def many_friends(server: Server) -> None:
    """Between two people there is one request, and one yes tells the other one once."""
    for number in range(3):
        one = await Person(server, f"One {number}").sign_in()
        two = await Person(server, f"Two {number}").sign_in()
        both = (
            one.do("POST", "/friends/by-name", {"nickname": two.name}),
            two.do("POST", "/friends/by-name", {"nickname": one.name}),
        )
        await asyncio.gather(*both)  # whether they are friends now depends on who was first
        expect("requests", (await server.rows("SELECT count(*) FROM friendships"))[0][0], number + 1)

    anna, ben = await Person(server, "Anna").sign_in(), await Person(server, "Ben").sign_in()
    await anna.do("POST", "/friends/by-name", {"nickname": "Ben"})
    await asyncio.gather(*(ben.do("PUT", f"/friends/{anna.id}", status=204) for _ in range(5)))
    told = (await anna.do("GET", "/social"))["notices"]
    expect("how often Anna is told", len(told), 1)

    game = await anna.do("POST", "/games")
    invites = f"/games/{game['id']}/invites"
    await asyncio.gather(*(anna.do("POST", invites, {"user_id": ben.id}, status=204) for _ in range(5)))
    expect("invitations", len((await ben.do("GET", "/social"))["invites"]), 1)


CHECKS: list[tuple[str, Callable[[Server], Awaitable[None]], Json]] = [
    ("1 both databases have the same steps", same_steps, {}),
    ("2 the log stays as it is, and impossible things are refused", guards, {}),
    ("3 many join a waiting room at the same moment", many_join, {}),
    ("4 many devices use one code at the same moment", one_code, {}),
    ("5 start is pressed many times at the same moment", one_start, {}),
    ("6 many settings change at the same moment", many_changes, {}),
    ("7 many games save at the same time", many_games, {}),
    ("8 many take one name or one email at the same moment", one_name, {}),
    ("9 friends ask, answer and invite many times at the same moment", many_friends, {}),
]


if __name__ == "__main__":
    sys.exit(asyncio.run(run_checks("database", CHECKS)))
