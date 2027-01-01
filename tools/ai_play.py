"""The connection to a service with AI bots, against a stand-in on this computer: a Medium bot that knows only the question."""

import asyncio
import json
import sys
import threading
import time
import uuid
from collections import deque
from functools import partial
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import zstandard
from live_play import Player
from server import Failed, Json, Person, Server, expect, run_checks

from hexgame.bots.easy import waits_for
from hexgame.bots.runner import choose_command
from hexgame.engine.apply import apply_event
from hexgame.engine.constants import RESOURCES
from hexgame.engine.events import Event
from hexgame.engine.projection import project_event, project_view
from hexgame.engine.scenario import scenario_from
from hexgame.engine.serialize import event_from_plain, state_from_json, to_plain

KEY = "test-key-4711"
COMMENT = "P0 is close to winning."


class FakeService:
    """`script` says how the next questions are answered, one word for each. When it is empty, it plays like Medium.

    500, 401         an error with this status, also for the question whether the service is there
    slow             answer after `delay_s` seconds
    nonsense         something that is no answer
    nothing          no command
    resting          the command of Medium, and that the AI does not think for itself
    illegal, strange a command that the engine refuses, and one that does not exist
    """

    def __init__(self) -> None:
        self.script: deque[str] = deque()
        self.delay_s = 3.0
        self.offer_delays: dict[int, float] = {}  # how long a seat thinks about an offer that waits for it
        self.offer_questions: list[tuple[int, str, float, float]] = []  # seat, offer, asked at, answered at
        self.is_down = ""  # a status for everything, until it is empty again
        self.asked: list[Json] = []
        self.answered: dict[tuple[int, int], Json] = {}  # the command for a seat at a position
        self.keys: set[str] = set()
        self._topos: dict[str, Any] = {}
        self._server = ThreadingHTTPServer(("127.0.0.1", 0), self._handler())
        threading.Thread(target=self._server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self._server.server_port}"

    def close(self) -> None:
        self._server.shutdown()
        self._server.server_close()

    def command(self, question: Json) -> Json:
        """Everything comes from the question."""
        topo = self._topos.setdefault(question["game"], scenario_from(question["map"]).topo)
        command, problem = choose_command("medium", question["view"], topo, "seed", question["offers_left"])
        if problem:
            raise Failed(problem)
        return {"kind": command.kind, **to_plain(command)}  # type: ignore[dict-item]

    def answer(self, question: Json) -> tuple[int, object]:
        self.asked.append(question)
        word = self.script.popleft() if self.script else ""
        if self.is_down or word.isdigit():
            return int(self.is_down or word), {}
        if word == "slow":
            time.sleep(self.delay_s)
        if word == "nonsense":
            return 200, ["hello"]
        commands = {"nothing": None, "illegal": {"kind": "build_road", "edge": "e:99:99:0"}, "strange": {"kind": "win"}}
        if word in commands:
            return 200, {"command": commands[word]}
        seat, started = question["seat"], time.monotonic()
        if offers := waits_for(question["view"], seat):
            time.sleep(self.offer_delays.get(seat, 0))
            self.offer_questions.append((seat, offers[0]["id"], started, time.monotonic()))
        command = self.answered[seat, question["seq"]] = self.command(question)
        comment = COMMENT if command["kind"] == "end_turn" else None
        return 200, {"command": command, "comment": comment, "away": word == "resting"}

    def _handler(self) -> type[BaseHTTPRequestHandler]:
        fake = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def do_POST(self) -> None:
                self._send(*fake.answer(json.loads(self.rfile.read(int(self.headers["content-length"])))))

            def do_GET(self) -> None:
                self._send(int(fake.is_down or 200), {})

            def _send(self, status: int, body: object) -> None:
                fake.keys.add(self.headers.get("authorization", ""))
                data = json.dumps(body).encode()
                try:
                    self.send_response(status)
                    self.send_header("content-length", str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)
                except ConnectionError:
                    self.close_connection = True  # the game did not wait any longer

            def log_message(self, format: str, *args: object) -> None:
                """Quiet."""

        return Handler


# --- Games ---


async def available(person: Person, wanted: bool = True) -> Json:
    for _ in range(100):
        bots: Json = (await person.do("GET", "/features"))["ai_bots"]
        if bots["available"] == wanted:
            return bots
        await asyncio.sleep(0.05)
    raise Failed(f"the page learns that the service is {bots}")


async def table(server: Server, names: tuple[str, ...] = ("Anna",), points: int = 12) -> list[Player]:
    """A started game: people first, an AI bot on seat 3, Medium bots on the others."""
    persons = [await Person(server, name).sign_in() for name in names]
    game = await persons[0].do("POST", "/games")
    path = f"/games/{game['id']}"
    await persons[0].do("PATCH", path, {"vp_target": points})
    for person in persons[1:]:
        await person.do("POST", f"/games/code/{game['invite_code']}/join", {})
    await available(persons[0])
    for seat in range(len(names), 4):
        level = "ai" if seat == 3 else "medium"
        await persons[0].do("PUT", f"{path}/seats/{seat}", {"type": "bot", "difficulty": level})
    await persons[0].do("POST", f"{path}/start")
    return [await Player(person, game["id"], seat).connect() for seat, person in enumerate(persons)]


async def play_until(players: list[Player], turn: int = 10_000) -> None:
    await asyncio.gather(*(p.play(lambda p=p: p.view["meta"]["turn"] >= turn) for p in players))  # type: ignore[misc]


async def all_clean(server: Server, game: str, refused: int = 0) -> None:
    """No bot needed the safe default, and the saved game can be played again."""
    rows = await server.rows("SELECT error_code FROM rejected_commands WHERE actor_kind <> 'human'")
    expect("refused commands of bots", len(rows), refused)
    failed = await server.rows("SELECT count(*) FROM moves WHERE CAST(actor_meta->>'fallback' AS boolean)")
    expect("bots that failed", failed[0][0], 0)
    checked = await asyncio.to_thread(server.run, "check-game", game)
    if checked.returncode:
        raise Failed(f"hexgame check-game: {checked.stdout[-500:]}{checked.stderr[-500:]}")


# --- The checks ---


async def whole_game(fake: FakeService, server: Server) -> None:
    """The service gets exactly what its seat sees, that is enough to play, and the game does what it says."""
    (anna,) = await table(server)
    await play_until([anna])
    expect("the game is over", anna.view["meta"]["phase"], "GAME_OVER")
    await all_clean(server, anna.game)
    number = uuid.UUID(anna.game)
    row = (await server.rows("SELECT scenario_def FROM games WHERE id = $1", number))[0]
    first = await server.rows("SELECT state FROM snapshots WHERE game_id = $1 AND step = 0", number)
    topo = scenario_from(json.loads(row["scenario_def"])).topo
    state = state_from_json(zstandard.ZstdDecompressor().decompress(first[0]["state"]), topo)
    stored: dict[int, list[Event]] = {}
    for entry in await server.rows("SELECT step, type, payload FROM events WHERE game_id = $1 ORDER BY seq", number):
        event = event_from_plain({"type": entry["type"], "payload": json.loads(entry["payload"])})
        stored.setdefault(entry["step"], []).append(event)
    asked = {question["seq"]: question for question in fake.asked}
    seen: list[Any] = []
    seq = followed = 0
    for event in stored.get(0, []):
        seq += 1
        seen += [entry for entry in [project_event(event, 3, seq)] if entry]
    query = "SELECT step, seat, command FROM moves WHERE game_id = $1 AND step > 0 ORDER BY step"
    for move in await server.rows(query, number):
        if question := asked.get(state.seq):
            same = json.loads(json.dumps(to_plain(project_view(state, 3)))) == question["view"]
            expect(f"the position before step {move['step']}", same, True)
            expect(f"the events before step {move['step']}", json.loads(json.dumps(seen)) == question["events"], True)
        if move["seat"] == 3 and (answer := fake.answered.get((3, state.seq))):
            saved = json.loads(move["command"])
            expect(f"step {move['step']}", {**saved, "kind": answer["kind"]}, json.loads(json.dumps(answer)))
            followed += 1
        for event in stored[move["step"]]:
            apply_event(state, event)
            seq += 1
            seen += [entry for entry in [project_event(event, 3, seq)] if entry]
    if followed < 40:
        raise Failed(f"only {followed} moves came from the service, so this proves nothing")
    print(f"         {followed} moves came from the service, and {len(asked)} questions were right")


async def failures(fake: FakeService, server: Server) -> None:
    """Whatever the service does, the game goes on, and everybody learns when the AI goes away and comes back."""
    (anna,) = await table(server)
    fake.delay_s = 1.5  # longer than the game waits here
    fake.script.extend([*("nothing", "illegal", "strange", "", "nonsense", "", "500", "", "slow"), *[""] * 5, "401"])
    await anna.play(lambda: not fake.script)
    heard = [entry["players"][3]["away"] for entry in anna.other if entry["type"] == "presence"]
    changes = [new for old, new in zip([False, *heard], heard, strict=False) if old != new]
    if len(changes) < 6 or changes[:2] != [True, False]:
        raise Failed(f"the AI goes away and comes back: {changes}")
    fake.is_down = "503"
    asked = len(fake.asked)
    await play_until([anna], anna.view["meta"]["turn"] + 12)
    if len(fake.asked) > asked + 1:
        raise Failed("a service that is away is asked again and again")
    expect("everybody knows it", (await available(anna.person, False))["reason"], "unavailable")
    fake.is_down = ""
    await available(anna.person)
    await play_until([anna])
    await all_clean(server, anna.game, refused=1)
    if len(fake.asked) < asked + 10:
        raise Failed("the service was hardly asked after it came back")


async def private(fake: FakeService, server: Server) -> None:
    """No names, no messages, no emojis, no numbers of ours, and the key appears nowhere."""
    anna, ben = await table(server, ("Zaphod", "Trillian"))
    assert anna.page and ben.page
    await anna.page.send(json.dumps({"type": "say", "id": str(uuid.uuid4()), "to": None, "text": "Xyzzy, my friend"}))

    def bought() -> int | None:
        """The first event of something that the AI seat has bought."""
        found = (e["seq"] for e in anna.events if e["payload"].get("seat") == 3 and "cost" in e["payload"])
        return next(found, None)

    turn = 12
    await play_until([anna, ben], turn)
    while (seq := bought()) is None and turn < 100:  # the dice decide when the seat can pay for something
        turn += 4
        await play_until([anna, ben], turn)
    if seq is None:
        raise Failed("the AI seat has bought nothing, so there is nothing to react to")
    react = {"type": "react", "id": str(uuid.uuid4()), "target": "event", "target_id": seq, "emoji": "swords"}
    await ben.page.send(json.dumps(react))
    await play_until([anna, ben], turn + 12)
    expect("the message was said", (await server.rows("SELECT count(*) FROM table_messages"))[0][0], 1)
    expect("the emoji was given", (await server.rows("SELECT count(*) FROM table_reactions"))[0][0], 1)
    text = json.dumps(fake.asked)
    names = [row["display_name"] for row in await server.rows("SELECT display_name FROM game_seats")]
    rows = await server.rows("SELECT id FROM users UNION SELECT id FROM games")
    ids = [str(uuid.UUID(str(row["id"]))) for row in rows]  # written as the server writes them
    if len(fake.asked) < 20:
        raise Failed("the service was hardly asked, so this proves nothing")
    if found := [word for word in ("Xyzzy", "swords", *names, *ids) if word in text]:
        raise Failed(f"{found} went to the service")
    expect("one name for the game", len({question["game"] for question in fake.asked}), 1)
    expect("the key", fake.keys, {f"Bearer {KEY}"})
    found = [await server.rows(f'SELECT * FROM "{name}"') for name in await server.tables()]
    saved = str([[tuple(row) for row in rows] for rows in found])
    pages = json.dumps([await anna.person.do("GET", "/features"), await anna.person.do("GET", f"/games/{anna.game}")])
    if KEY in saved + pages + server.log.read_text():
        raise Failed("the key can be read somewhere")


async def rests(fake: FakeService, server: Server) -> None:
    """The service plays, but says that the AI is away. Everybody sees it, and when it is back."""
    (anna,) = await table(server)

    def away() -> bool | None:
        heard = [entry for entry in anna.other if entry["type"] == "presence"]
        return heard[-1]["players"][3]["away"] if heard else None

    fake.script.extend(["resting"] * 6)
    await anna.play(lambda: away() is True)
    asked, answered = len(fake.asked), len(fake.answered)
    await anna.play(lambda: away() is False)
    if len(fake.asked) == asked or len(fake.answered) == answered:
        raise Failed("a service that lets the AI rest is not asked any more")
    expect("how long the game waits", {question["answer_within_s"] for question in fake.asked}, {60})
    await play_until([anna], anna.view["meta"]["turn"] + 4)
    await all_clean(server, anna.game)


async def nobody_waits(fake: FakeService, server: Server) -> None:
    """While the service thinks, everybody sees it, and people can talk. A crash in the middle changes nothing."""
    (anna,) = await table(server)
    assert anna.page
    fake.delay_s = 2
    fake.script.extend(["slow"] * 3)

    def thinks() -> bool:
        heard = [entry for entry in anna.other if entry["type"] == "presence"]
        return bool(heard and heard[-1]["players"][3]["thinking"])

    await anna.play(thinks)
    started = time.monotonic()
    await anna.page.send(json.dumps({"type": "say", "id": str(uuid.uuid4()), "to": None, "text": "Hello"}))
    while not any(entry["type"] == "talk" for entry in anna.other):
        await anna.receive()
    if time.monotonic() - started > 0.5:
        raise Failed("a message has to wait until the service has answered")
    server.kill()
    await server.start()
    await available(anna.person)
    await anna.connect()
    fake.script.clear()
    await play_until([anna], 30)
    await all_clean(server, anna.game)


async def comments(fake: FakeService, server: Server) -> None:
    (anna,) = await table(server)
    await play_until([anna], 6)
    path = f"/games/{anna.game}/comments"
    await anna.person.refused("GET", path, None, 403, "FORBIDDEN")
    await play_until([anna])
    found = await anna.person.do("GET", path)
    if len(found) < 5 or {(entry["seat"], entry["text"]) for entry in found} != {(3, COMMENT)}:
        raise Failed(f"the comments are {found[:3]}")
    expect("in the order of the game", found, sorted(found, key=lambda entry: entry["turn"]))
    ben = await Person(server, "Ben").sign_in()
    await ben.refused("GET", path, None, 403, "NOT_IN_GAME")


async def efforts(fake: FakeService, server: Server) -> None:
    """Every AI bot has its own effort. The waiting room shows it, and every question of its seat says it."""
    anna, ben = [await Person(server, name).sign_in() for name in ("Anna", "Ben")]
    game = await anna.do("POST", "/games")
    path = f"/games/{game['id']}"
    await available(anna)

    async def bot(seat: int, level: str, **more: str) -> list[str | None]:
        """The efforts of all seats, after this change."""
        room = await anna.do("PUT", f"{path}/seats/{seat}", {"type": "bot", "difficulty": level, **more})
        return [entry["effort"] for entry in room["seats"]]

    await bot(1, "ai", effort="max")
    await bot(2, "ai")
    expect("without a choice, it is the middle", await bot(3, "ai", effort="low"), [None, "max", "medium", "low"])
    expect("another level has no effort", await bot(2, "medium", effort="high"), [None, "max", None, "low"])
    expect("and a new AI bot starts in the middle", await bot(2, "ai"), [None, "max", "medium", "low"])
    await anna.do("PUT", f"{path}/seats/2", {"type": "bot", "difficulty": "ai", "effort": "huge"}, status=422)
    await anna.do("PUT", f"{path}/seats/2", {"type": "open"})
    await ben.do("POST", f"/games/code/{game['invite_code']}/join", {})
    seen = [entry["effort"] for entry in (await ben.do("GET", path))["seats"]]
    expect("the others see it too", seen, [None, "max", None, "low"])
    await ben.do("POST", f"{path}/leave")
    await bot(2, "ai", effort="high")
    await anna.do("PATCH", path, {"vp_target": 12})
    await anna.do("POST", f"{path}/start")
    player = await Player(anna, game["id"], 0).connect()
    await play_until([player], 8)
    server.kill()
    await server.start()
    await available(anna)
    await player.connect()
    before = len(fake.asked)
    await play_until([player], 20)
    for what, asked in (("before the restart", fake.asked[:before]), ("after it", fake.asked[before:])):
        found = {(question["seat"], question["effort"]) for question in asked}
        expect(f"the efforts {what}", found, {(1, "max"), (2, "high"), (3, "low")})
    await all_clean(server, game["id"])


async def offers(fake: FakeService, server: Server) -> None:
    """TRD-13: all AI bots that have an offer to answer think at the same time, and each is asked once."""
    anna = await Person(server, "Anna").sign_in()
    game = await anna.do("POST", "/games")
    path = f"/games/{game['id']}"
    await available(anna)
    for seat in (1, 2, 3):
        await anna.do("PUT", f"{path}/seats/{seat}", {"type": "bot", "difficulty": "ai"})
    await anna.do("POST", f"{path}/start")
    player = await Player(anna, game["id"], 0).connect()

    def can_offer() -> bool:
        meta = player.view["meta"]
        return meta["active"] == 0 and meta["phase"] == "ACTION" and any(player.view["me"]["hand"].values())

    await player.play(can_offer)
    give = next(card for card, number in player.view["me"]["hand"].items() if number)
    receive = next(card for card in RESOURCES if card != give)
    trade = {"kind": "propose_trade", "give": {give: 1}, "receive": {receive: 1}, "to": "all"}

    async def offer() -> str:
        known = {entry["id"] for entry in player.view["offers"]}
        expect("the offer is made", (await player.send(trade))["ok"], True)
        while not (new := [e["id"] for e in player.view["offers"] if e["seat"] == 0 and e["id"] not in known]):
            await player.receive()
        return str(new[0])

    def answers(name: str) -> list[int]:
        """The seats that have answered this offer, in the order of their answers."""
        found = [event["payload"] for event in player.events if event["type"] == "TradeResponded"]
        return [entry["seat"] for entry in found if entry["offer_id"] == name]

    async def all_answer(name: str) -> None:
        while len(answers(name)) < 3:
            await player.receive()

    # Different times, so that the order shows that nobody waits for another one
    fake.offer_delays = {1: 3.0, 2: 2.0, 3: 1.0}
    started = time.monotonic()
    first = await offer()
    await all_answer(first)
    if (took := time.monotonic() - started) > 4.5:
        raise Failed(f"three bots need {took:.1f} s, so they think one after another")
    expect("the quickest answers first", answers(first), [3, 2, 1])
    asked = [(seat, begin, end) for seat, about, begin, end in fake.offer_questions if about == first]
    expect("each is asked once", sorted(seat for seat, _, _ in asked), [1, 2, 3])
    if max(begin for _, begin, _ in asked) >= min(end for _, _, end in asked):
        raise Failed("the questions were not open at the same time")
    heard = [entry["players"] for entry in player.other if entry["type"] == "presence"]
    if [False, True, True, True] not in [[seat["thinking"] for seat in players] for players in heard]:
        raise Failed("the page does not show that all three are thinking")

    withdrawn = await offer()
    await asyncio.sleep(0.5)  # they all think about it now
    expect("it is withdrawn", (await player.send({"kind": "cancel_trade", "offer_id": withdrawn}))["ok"], True)
    second = await offer()
    await all_answer(second)
    expect("nobody answers the withdrawn offer", answers(withdrawn), [])
    expect("everybody answers the next one", sorted(answers(second)), [1, 2, 3])

    third = await offer()
    await asyncio.sleep(0.5)
    assert player.page
    await player.page.close()  # the game pauses, and nobody waits for the answers
    await asyncio.sleep(1)
    await player.connect()

    def answered() -> list[int]:
        """From the position, because a page that comes back gets no events of the time before."""
        (entry,) = [entry for entry in player.view["offers"] if entry["id"] == third]
        return sorted(entry["accepted"] + entry["declined"])

    while answered() != [1, 2, 3]:
        await player.receive()
    await all_clean(server, game["id"])


async def without_service(fake: FakeService, server: Server) -> None:
    anna = await Person(server, "Anna").sign_in()
    await available(anna)
    rooms = [(await anna.do("POST", "/games"))["id"] for _ in range(2)]
    seat = {"type": "bot", "difficulty": "ai"}
    for number in (1, 2):
        await anna.do("PUT", f"/games/{rooms[0]}/seats/{number}", seat)
    await anna.do("PUT", f"/games/{rooms[0]}/seats/3", {"type": "bot"})
    server.kill()
    server.env["AI_BOTS_URL"] = ""
    await server.start()
    expect("the page learns it", await available(anna, False), {"available": False, "reason": "off", "max_seats": 3})
    await anna.refused("PUT", f"/games/{rooms[1]}/seats/1", seat, 409, "AI_UNAVAILABLE")
    await anna.refused("POST", f"/games/{rooms[0]}/start", None, 409, "AI_UNAVAILABLE")
    asked = len(fake.asked)
    server.kill()
    server.env["AI_BOTS_URL"] = fake.url
    await server.start()
    await available(anna)
    await anna.do("POST", f"/games/{rooms[0]}/start")
    server.kill()
    server.env["AI_BOTS_URL"] = ""
    await server.start()
    asked = len(fake.asked)
    player = await Player(anna, rooms[0], 0).connect()
    while not (heard := [entry for entry in player.other if entry["type"] == "presence"]):
        await player.receive()
    expect("an AI bot is away", [entry["away"] for entry in heard[-1]["players"]], [False, True, True, False])
    await play_until([player], 30)
    expect("nobody was asked", len(fake.asked), asked)
    await all_clean(server, rooms[0])


CHECKS: list[tuple[str, Any, Json]] = [
    ("a whole game: the service gets what its seat sees, and its commands are played", whole_game, {}),
    ("with every kind of failure, Medium plays on", failures, {"AI_BOTS_TIMEOUT_S": "1"}),
    ("the service can say that the AI is away, and plays on", rests, {}),
    ("no names, messages, emojis or IDs leave the server, and the key stays secret", private, {}),
    ("while the service thinks, nobody else waits, also after a crash", nobody_waits, {}),
    ("the comments can be read only after the end", comments, {}),
    ("every AI bot has its own effort, also after a crash", efforts, {}),
    ("all AI bots with an offer to answer think at the same time", offers, {}),
    ("without a service, there are no AI bots, and a started game goes on", without_service, {}),
]


def main() -> int:
    fakes = [FakeService() for _ in CHECKS]
    checks = [
        (
            f"{number} {title}",
            partial(check, fake),
            {"AI_BOTS_URL": fake.url, "AI_BOTS_KEY": KEY, "AI_BOTS_CHECK_AGAIN_S": "0.2", **more},
        )
        for number, ((title, check, more), fake) in enumerate(zip(CHECKS, fakes, strict=True), 1)
    ]
    try:
        return asyncio.run(run_checks("ai", checks))
    finally:
        for fake in fakes:
            fake.close()


if __name__ == "__main__":
    sys.exit(main())
