"""Whole games over real connections: people, bots, a crash in the middle, lost connections and time limits."""

import asyncio
import json
import sys
import time
import uuid
from collections.abc import Awaitable, Callable
from contextlib import suppress

from bot_games import choose_command, seats_to_ask
from server import Failed, Json, Person, Server, expect, numbers, run_checks
from websockets.asyncio.client import ClientConnection
from websockets.exceptions import ConnectionClosed

from hexgame.engine.scenario import load_scenario
from hexgame.engine.serialize import to_plain
from hexgame.engine.testkit.builder import practice_board


class Player:
    """A person at the table. The Easy bot thinks for them, and only with what this person sees."""

    def __init__(self, person: Person, game: str, seat: int) -> None:
        self.person, self.game, self.seat = person, game, seat
        self.page: ClientConnection | None = None
        self.view: Json = {}
        self.seq = 0
        self.events: list[Json] = []
        self.results: dict[str, Json] = {}
        self.other: list[Json] = []
        self.moves = 0

    async def connect(self) -> "Player":
        self.page = await self.person.open(self.game)
        while not await self.receive() == "welcome":
            pass
        return self

    async def receive(self, wait_s: float = 10) -> str:
        assert self.page
        message = json.loads(await asyncio.wait_for(self.page.recv(), wait_s))
        kind: str = message["type"]
        if kind == "welcome":
            self.view, self.seq, self.shape = message["view"], message["seq"], message["shape"]
            expect("my seat", message["seat"], self.seat)
        elif kind == "update":
            if message["from_seq"] != self.seq + 1:
                raise Failed(f"seat {self.seat} has events until {self.seq}, and then {message['from_seq']} comes")
            expect("the number of the last event", message["to_seq"], message["view"]["meta"]["seq"])
            numbers = [event["seq"] for event in message["events"]]
            if numbers != sorted(numbers) or numbers and numbers[-1] > message["to_seq"]:
                raise Failed(f"the events have the wrong order: {numbers}")
            self.view, self.seq = message["view"], message["to_seq"]
            self.events += message["events"]
        elif kind == "command_result":
            self.results[message["id"]] = message
        else:
            self.other.append(message)
        return kind

    def is_asked(self) -> bool:
        return self.seat in seats_to_ask(self.view)  # type: ignore[arg-type]

    def think(self) -> Json:
        name = self.view["meta"]["scenario_id"]
        topo = (practice_board()[0] if name == "practice" else load_scenario(name)).topo
        command, error = choose_command("easy", self.view, topo, f"{self.seat}|{self.seq}")  # type: ignore[arg-type]
        if error:
            raise Failed(f"the Easy bot fails with the view of seat {self.seat}: {error}")
        return {"kind": command.kind, **to_plain(command)}

    async def send(self, command: Json, number: str | None = None) -> Json:
        """Send a command and wait for the answer."""
        assert self.page
        number = number or str(uuid.uuid4())
        self.results.pop(number, None)
        await self.page.send(json.dumps({"type": "command", "id": number, "command": command}))
        while number not in self.results:
            await self.receive()
        return self.results[number]

    async def play(self, until: Callable[[], bool]) -> None:
        """Move whenever it is my turn."""
        while not until() and self.view["meta"]["phase"] != "GAME_OVER":
            if self.is_asked():
                seq = self.seq
                result = await self.send(self.think())
                if not result["ok"] and self.seq == seq:
                    raise Failed(f"seat {self.seat}: refused although it was legal: {result['error']}")
                self.moves += 1
            else:
                await self.receive()


async def new_game(server: Server, people: int = 2, level: str = "easy", **options: object) -> list[Player]:
    """A started game with this many people on the first seats and Easy bots on the others. `level` is for seat 3."""
    names = ["Anna", "Ben", "Cleo"][:people]
    persons = [await Person(server, name).sign_in() for name in names]
    game = await persons[0].do("POST", "/games")
    path = f"/games/{game['id']}"
    if options:
        await persons[0].do("PATCH", path, options)
    if level != "easy":
        await persons[0].do("PUT", f"{path}/seats/3", {"type": "bot", "difficulty": level})
    if people == 1:
        await persons[0].do("PUT", f"{path}/seats/1", {"type": "bot"})
    for person in persons[1:]:
        await person.do("POST", f"/games/code/{game['invite_code']}/join", {})
    if people > 1:
        await persons[1].refused("POST", f"{path}/start", None, 403, "FORBIDDEN")
    await persons[0].do("POST", f"{path}/start")
    if limits := getattr(server, "limits", None):
        for row in await server.rows("SELECT id, timers FROM games"):
            timers = json.dumps(json.loads(row["timers"]) | limits)
            await server.rows("UPDATE games SET timers = $1 WHERE id = $2", timers, row["id"])
    return [Player(person, game["id"], seat) for seat, person in enumerate(persons)]


async def start_is_saved(server: Server) -> None:
    anna = await Person(server, "Anna").sign_in()
    game = await anna.do("POST", "/games")
    path = f"/games/{game['id']}"
    await anna.refused("POST", f"{path}/start", None, 409, "SEATS_OPEN")
    await anna.do("PUT", f"{path}/seats/1", {"type": "bot"})
    started = await anna.do("POST", f"{path}/start")
    expect("the status", (started["status"], started["can_start"]), ("in_progress", False))
    await anna.refused("POST", f"{path}/start", None, 409, "GAME_ALREADY_STARTED")
    await anna.refused("PATCH", path, {"vp_target": 12}, 409, "GAME_ALREADY_STARTED")
    row = (await server.rows("SELECT * FROM games"))[0]
    expect("the length of the seed", len(row["rng_seed"]), 32)
    moves = await server.rows("SELECT * FROM moves")
    expect("one move", [(move["step"], move["command_kind"]) for move in moves], [(0, "new_game")])
    snapshots = await server.rows("SELECT step, seq, reason, state_hash FROM snapshots")
    expect("one snapshot", [(shot["step"], shot["seq"]) for shot in snapshots], [(0, row["head_seq"])])
    same = {bytes(snapshots[0]["state_hash"]), bytes(moves[0]["state_hash_after"]), bytes(row["head_state_hash"])}
    expect("the same hash everywhere", len(same), 1)
    events = await server.rows("SELECT type, public_payload, visible_to FROM events ORDER BY seq")
    expect("the first event", events[0]["type"], "GameCreated")
    decks = next(event for event in events if event["type"] == "DecksShuffled")
    expect("everybody learns only the size of the decks", list(json.loads(decks["public_payload"])), ["counts"])
    expect("nobody may see the order of the cards", numbers(decks["visible_to"]), [])
    checked = await asyncio.to_thread(server.run, "check-game", game["id"])
    expect("hexgame check-game", checked.stdout.strip(), "1 moves, 0 problems")
    shown = await asyncio.to_thread(server.run, "show-game", game["id"], "--step", "0")
    expect("hexgame show-game --step 0 shows the phase", json.loads(shown.stdout)["turn"]["phase"], "SETUP_R1")


async def whole_game(server: Server) -> None:
    anna, ben = await new_game(server, level="medium")
    await anna.connect()
    await ben.connect()
    crashes = 0

    async def rounds(turn: int) -> None:
        await asyncio.gather(*(p.play(lambda p=p: p.view["meta"]["turn"] >= turn) for p in (anna, ben)))  # type: ignore[misc]

    for turn in (12, 30):
        await rounds(turn)
        before = {player.seat: player.seq for player in (anna, ben)}
        server.kill()
        await server.start()
        crashes += 1
        for player in (anna, ben):
            await player.connect()
            if player.seq < before[player.seat]:
                raise Failed(f"seat {player.seat} saw event {before[player.seat]}, but after the crash it is gone")
    await rounds(10_000)
    expect("the game is over for both", [p.view["meta"]["phase"] for p in (anna, ben)], ["GAME_OVER"] * 2)
    if min(anna.moves, ben.moves) < 40:
        raise Failed("the people made hardly any moves")
    row = (await server.rows("SELECT status, winner_seat, head_step, head_seq FROM games"))[0]
    winner = anna.view["meta"]["winner"]
    expect("status and winner in the database", (row["status"], row["winner_seat"]), ("finished", winner))
    ranks = await server.rows("SELECT seat, final_vp, final_rank FROM game_seats ORDER BY seat")
    expect("the points in the database", [r["final_vp"] for r in ranks], [p["vp"] for p in anna.view["players"]])
    expect("the winner has rank 1", [r["seat"] for r in ranks if r["final_rank"] == 1], [winner])
    count = (await server.rows("SELECT count(*) FROM moves"))[0][0]
    expect("no gap between the moves", count, row["head_step"] + 1)
    expect("no gap between the events", (await server.rows("SELECT count(*) FROM events"))[0][0], row["head_seq"])
    failed = await server.rows("SELECT count(*) FROM moves WHERE CAST(actor_meta->>'fallback' AS boolean)")
    expect("bots that failed", failed[0][0], 0)
    checked = await asyncio.to_thread(server.run, "check-game", anna.game)
    if checked.returncode or f"{count} moves, 0 problems" not in checked.stdout:
        raise Failed(f"hexgame check-game: {checked.stdout[-500:]}{checked.stderr[-1500:]}")
    print(f"         {row['head_step']} moves, {row['head_seq']} events, {crashes} crashes")


async def strange_messages(server: Server) -> None:
    anna, ben = await new_game(server)
    await anna.connect()
    await ben.connect()
    first = anna if anna.view["meta"]["active"] == 0 else ben
    players = [anna, ben]
    await asyncio.gather(*(p.play(lambda p=p: p.view["meta"]["turn"] >= 3) for p in players))  # type: ignore[misc]
    me = first

    def my_roll(player: Player) -> bool:
        meta = player.view["meta"]
        return bool(meta["active"] == me.seat and meta["phase"] == "TURN_START" and not player.view["pending"])

    await asyncio.gather(*(p.play(lambda p=p: my_roll(p)) for p in players))  # type: ignore[misc]
    number, seq = str(uuid.uuid4()), me.seq
    expect("roll", (await me.send({"kind": "roll_dice"}, number))["ok"], True)
    after = me.seq
    again = await me.send({"kind": "roll_dice"}, number)
    expect("the same message again gives the same answer", again["ok"], True)
    rolled = (await server.rows("SELECT count(*) FROM moves WHERE client_msg_id = $1", uuid.UUID(number)))[0][0]
    expect("but it is done only once", rolled, 1)
    server.kill()
    await server.start()
    for player in players:
        await player.connect()
    expect("also after a crash", (await me.send({"kind": "roll_dice"}, number))["ok"], True)
    expect(
        "still only once", len(await server.rows("SELECT 1 FROM moves WHERE client_msg_id = $1", uuid.UUID(number))), 1
    )
    if after <= seq:
        raise Failed("the answer came before the update, or there was no update")
    for bad in (
        {"kind": "roll_dice", "extra": 1},
        {"kind": "build_road"},
        {"kind": "build_road", "edge": 7},
        {"kind": "resign_seat", "seat": 1},
        {"kind": "nonsense"},
        {},
    ):
        error = (await me.send(bad))["error"]
        expect(f"{bad} is refused", error["code"], "INVALID_PARAMS")
    error = (await me.send({"kind": "build_road", "edge": "e:0:0:W"}))["error"]
    if error["code"] == "INVALID_PARAMS" and not error["details"].get("rule"):
        expect("the refusal has a text for the player", error["message_key"], "errors.invalid_params")
    assert me.page
    for text in ("no json", "[]", '{"type":"command"}', json.dumps({"type": "resync", "after_seq": "x"}), "x" * 20_000):
        await me.page.send(text)
    await me.page.send(json.dumps({"type": "resync", "after_seq": me.seq - 3}))
    old, known = me.seq, len(me.events)
    me.seq -= 3
    while await me.receive() != "update":
        pass
    if me.seq < old:
        raise Failed("resync does not bring back all events")
    print(f"         resync brought {len(me.events) - known} events back")
    await me.page.send(json.dumps({"type": "resync", "after_seq": 999_999}))
    while await me.receive() != "welcome":
        pass
    other = await new_game(server, 1)
    try:
        page = await other[0].person.open(me.game)
        await asyncio.wait_for(page.recv(), 5)
        raise Failed("a stranger sees the game")
    except ConnectionClosed as closed:
        expect("a stranger is sent away", closed.rcvd and closed.rcvd.code, 4403)


def my_action(player: Player) -> bool:
    """My turn, after the roll, and nothing to decide first."""
    meta = player.view["meta"]
    return bool(meta["active"] == player.seat and meta["phase"] == "ACTION" and not player.view["pending"])


async def pause_and_absence(server: Server) -> None:
    anna, ben = await new_game(server)
    await asyncio.sleep(0.5)
    steps = "SELECT head_step FROM games"
    expect("nobody is connected, so the bots wait", (await server.rows(steps))[0][0], 0)
    await anna.connect()
    await ben.connect()
    await asyncio.gather(*(p.play(lambda p=p: p.view["meta"]["turn"] >= 4) for p in (anna, ben)))  # type: ignore[misc]
    path = f"/games/{anna.game}"
    await anna.person.refused("POST", f"{path}/seats/1/bot", {}, 403, "FORBIDDEN")
    assert ben.page and anna.page
    await ben.page.close()
    await asyncio.sleep(0.2)
    await anna.person.do("POST", f"{path}/seats/1/bot", {}, status=204)
    until = anna.view["meta"]["turn"] + 6
    await asyncio.wait_for(anna.play(lambda: anna.view["meta"]["turn"] >= until), 30)
    expect("a bot plays for Ben", anna.view["players"][1]["controller"], "bot")
    await anna.play(lambda: my_action(anna))
    end_turn = {"type": "command", "id": str(uuid.uuid4()), "command": {"kind": "end_turn"}}
    await anna.page.send(json.dumps(end_turn))
    await anna.page.close()  # now three bots could play one after another, but nobody would see it
    await asyncio.sleep(0.5)
    step = (await server.rows(steps))[0][0]
    await asyncio.sleep(1)
    expect("everybody is away, so the bots wait", (await server.rows(steps))[0][0], step)
    await anna.connect()
    turn = anna.view["meta"]["turn"]
    await asyncio.wait_for(anna.play(lambda: anna.view["meta"]["turn"] > turn), 30)
    await ben.connect()
    refused = await ben.send({"kind": "end_turn"})
    expect("Ben has to ask first", (refused["ok"], refused["error"]["code"]), (False, "FORBIDDEN"))
    await ben.person.do("POST", f"{path}/seats/me/return", status=204)
    while ben.view["players"][1]["controller"] != "human":
        await ben.receive()
    turn = ben.view["meta"]["turn"] + 5
    await asyncio.gather(*(p.play(lambda p=p: p.view["meta"]["turn"] >= turn) for p in (anna, ben)))  # type: ignore[misc]
    await ben.person.do("POST", f"{path}/leave", status=204)
    while not ben.view["players"][1]["resigned"]:
        await ben.receive()
    await ben.person.refused("POST", f"{path}/seats/me/return", {}, 403, "FORBIDDEN")
    turn = anna.view["meta"]["turn"] + 5
    await asyncio.wait_for(anna.play(lambda: anna.view["meta"]["turn"] >= turn), 30)
    await ben.person.refused("POST", f"{path}/end", {}, 403, "FORBIDDEN")
    await anna.person.do("POST", f"{path}/end", status=204)
    while anna.view["meta"]["phase"] != "GAME_OVER":
        await anna.receive()
    row = (await server.rows("SELECT status, winner_seat FROM games"))[0]
    expect("ended without a winner", (row["status"], row["winner_seat"]), ("finished", None))


async def everybody_leaves(server: Server) -> None:
    anna, ben = await new_game(server)
    await anna.connect()
    for player in (anna, ben):
        await player.person.do("POST", f"/games/{anna.game}/leave", status=204)
    expect("the game is over", (await server.rows("SELECT status FROM games"))[0][0], "finished")
    last = (await server.rows("SELECT payload FROM events ORDER BY seq DESC LIMIT 1"))[0][0]
    expect("the reason", json.loads(last)["reason"], "no_players")


async def time_limits(server: Server) -> None:
    """The shortest limit for players is 120 s. The proof writes 1 s into the database right after the start."""
    server.limits = {"turn_timeout_s": 1, "decision_timeout_s": 1}  # type: ignore[attr-defined]
    for _ in range(20):
        anna, ben = await new_game(server)
        await anna.connect()
        if anna.view["meta"]["active"] > 1:
            break  # a bot begins, so a bot also has the last place of the setup and the first turn
    await ben.connect()
    await asyncio.gather(*(p.play(lambda p=p: p.view["meta"]["turn"] >= 1) for p in (anna, ben)))  # type: ignore[misc]
    started = time.monotonic()
    while anna.view["players"][0]["controller"] == "human" or anna.view["players"][1]["controller"] == "human":
        await anna.receive(15)
        if time.monotonic() - started > 40:
            raise Failed("nobody did anything for 40 s, but no bot took over")
    taken = [event["payload"] for event in anna.events if event["type"] == "SeatControllerChanged"]
    expect("bots took over because of the time", [entry["reason"] for entry in taken], ["timeouts"] * 2)
    count = await server.rows("SELECT count(*) FROM moves WHERE actor_kind = 'timeout'")
    if count[0][0] < 6:
        raise Failed(f"only {count[0][0]} moves because of the time")
    if not any(message["type"] == "timer" and message["deadline"] for message in anna.other):
        raise Failed("the players do not learn when their time is over")


async def trade_table(server: Server) -> None:
    (anna,) = await new_game(server, 1)
    await anna.connect()
    assert anna.page

    await anna.play(lambda: my_action(anna))
    await anna.page.send(json.dumps({"type": "trade_table", "open": True}))
    turn = anna.view["meta"]["turn"]
    await anna.play(lambda: anna.view["meta"]["turn"] > turn)
    with suppress(TimeoutError):  # Anna may have to answer something, for example after a 7
        await asyncio.wait_for(anna.play(lambda: anna.view["meta"]["turn"] > turn + 1), 2)
    meta = anna.view["meta"]
    expect("the next bot waits in its turn", (meta["turn"], meta["phase"]), (turn + 1, "ACTION"))
    await anna.page.send(json.dumps({"type": "trade_table", "open": False}))
    await asyncio.wait_for(anna.play(lambda: anna.view["meta"]["turn"] > turn + 1), 5)


async def offer_in_its_turn(server: Server) -> None:
    """Both levels. The trade table stays open, as on the screen, and the answer comes without waiting for it."""
    for level in ("easy", "medium"):
        anna = await Person(server, "Anna").sign_in()
        game = await anna.do("POST", "/games")
        path = f"/games/{game['id']}"
        for seat in (1, 2, 3):
            room = await anna.do("PUT", f"{path}/seats/{seat}", {"type": "bot", "difficulty": level})
            expect("the level of the bot", room["seats"][seat]["difficulty"], level)
        await anna.do("POST", f"{path}/start")
        player = await Player(anna, game["id"], 0).connect()
        assert player.page
        await player.page.send(json.dumps({"type": "trade_table", "open": True}))

        def can_offer(player: Player = player) -> bool:
            view = player.view
            others_turn = view["meta"]["phase"] == "ACTION" and view["meta"]["active"] != 0 and not view["pending"]
            return others_turn and bool(view["me"]["hand"])

        while not can_offer():
            try:
                await asyncio.wait_for(player.play(can_offer), 3)
            except TimeoutError:  # without cards there is nothing to offer, and the bot would wait for a long time
                for is_open in (False, True):
                    await player.page.send(json.dumps({"type": "trade_table", "open": is_open}))
        hand, turn = player.view["me"]["hand"], player.view["meta"]["turn"]
        give = max(hand, key=lambda card: hand[card])
        want = next(card for card in ("wool", "brick") if card != give)
        command = {
            "kind": "propose_trade",
            "give": {give: 1},
            "receive": {want: 1},
            "to": [player.view["meta"]["active"]],
        }
        expect("I make an offer", (await player.send(command))["ok"], True)
        with suppress(TimeoutError):
            async with asyncio.timeout(5):
                while not any(event["type"] == "TradeResponded" for event in player.events):
                    await player.receive()
        answers = [event for event in player.events if event["type"] == "TradeResponded"]
        expect(
            f"the {level} bot answers within 5 seconds, in the same turn",
            (len(answers) > 0, player.view["meta"]["turn"]),
            (True, turn),
        )


async def bot_settings(server: Server) -> None:
    """The host sets how many offers a bot makes: in the waiting room, in the running game, and it survives a crash."""
    anna, ben = await Person(server, "Anna").sign_in(), await Person(server, "Ben").sign_in()
    game = await anna.do("POST", "/games")
    path = f"/games/{game['id']}"
    expect("the start", game["bots"], {"offers_per_turn": 1, "speed": "normal"})
    await anna.do("PATCH", path, {"vp_target": 25})  # so that nobody wins during this check
    await ben.do("POST", f"/games/code/{game['invite_code']}/join", {})
    for seat in (2, 3):
        await anna.do("PUT", f"{path}/seats/{seat}", {"type": "bot", "difficulty": "medium"})

    async def change(options: Json) -> Json:
        await anna.do("PATCH", f"{path}/bots", options, status=204)
        changed: Json = await anna.do("GET", path)
        return changed

    await ben.refused("PATCH", f"{path}/bots", {"offers_per_turn": 0}, 403, "FORBIDDEN")
    for bad in (
        {"offers_per_turn": 3},
        {"offers_per_turn": -1},
        {"speed": "now"},
        {"trade_wait_s": 0},
        {"level": "easy"},
    ):
        await anna.do("PATCH", f"{path}/bots", bad, status=422)
    room = await change({"offers_per_turn": 0, "speed": "fast"})
    expect("in the waiting room", room["bots"], {"offers_per_turn": 0, "speed": "fast"})
    room = await change({"trade_wait_s": 15})
    expect(
        "the rest stays", (room["bots"], room["timers"]["trade_wait_s"]), ({"offers_per_turn": 0, "speed": "fast"}, 15)
    )
    await anna.do("POST", f"{path}/start")
    players = [await Player(person, game["id"], seat).connect() for seat, person in enumerate((anna, ben))]

    def turn() -> int:
        return int(players[0].view["meta"]["turn"])

    async def play(turns: int) -> list[int]:
        """The number of offers of each turn of a bot. Nobody else makes offers."""
        for player in players:
            player.events.clear()
        end = turn() + turns
        await asyncio.gather(*(p.play(lambda p=p: p.view["meta"]["turn"] >= end) for p in players))  # type: ignore[misc]
        offers, number = {}, 0
        for event in players[0].events:
            if event["type"] == "TurnStarted":
                number += 1
                offers[number] = 0
            elif event["type"] == "TradeOffered":
                offers[number] = offers.get(number, 0) + 1
        return list(offers.values())

    expect("no offers with 0", sum(await play(24)), 0)
    await ben.refused("PATCH", f"{path}/bots", {"offers_per_turn": 1}, 403, "FORBIDDEN")
    changed = await change({"offers_per_turn": 1})
    expect("in the running game", changed["bots"], {"offers_per_turn": 1, "speed": "fast"})
    expect("the most offers in one turn with 1", max(await play(24)), 1)
    server.kill()
    await server.start()
    expect("after a crash", (await anna.do("GET", path))["bots"], {"offers_per_turn": 1, "speed": "fast"})
    players = [await player.connect() for player in players]
    expect("and the bots still make offers", max(await play(24)), 1)
    checked = await asyncio.to_thread(server.run, "check-game", game["id"])
    expect("the settings change nothing in the saved moves", checked.returncode, 0)


async def nothing_leaks(server: Server) -> None:
    """Everything that Anna receives, searched for what she must not know."""
    anna, ben = await new_game(server)
    await anna.connect()
    await ben.connect()
    await asyncio.gather(*(p.play(lambda p=p: p.view["meta"]["turn"] >= 90) for p in (anna, ben)))  # type: ignore[misc]
    secret = {
        (row["seq"], row["type"]): json.loads(row["payload"])
        for row in await server.rows("SELECT seq, type, payload, visible_to FROM events WHERE visible_to IS NOT NULL")
        if 0 not in numbers(row["visible_to"])
    }
    seen = {(event["seq"], event["type"]): event["payload"] for event in anna.events}
    checked = 0
    for key, payload in secret.items():
        if key in seen:
            checked += 1
            leaked = [name for name in ("card_id", "card_type", "cards", "payload", "answer") if name in seen[key]]
            if leaked:
                raise Failed(f"Anna sees {leaked} of {key}: {seen[key]} of {payload}")
    if checked < 20:
        raise Failed(f"only {checked} secret events, that proves nothing")
    seed = (await server.rows("SELECT rng_seed FROM games"))[0][0]
    everything = json.dumps([anna.view, anna.events, await anna.person.do("GET", f"/games/{anna.game}")])
    if bytes(seed).hex() in everything or "rng_seed" in everything:
        raise Failed("the seed is visible")
    print(f"         {checked} secret events of others checked")


async def table_talk(server: Server) -> None:
    """Messages and reactions reach everybody, survive a crash, and change nothing in the game."""
    anna, ben = await new_game(server)
    await asyncio.gather(anna.connect(), ben.connect())

    async def send(player: Player, message: Json) -> str | None:
        """The error, or None."""
        number = str(uuid.uuid4())
        assert player.page
        await player.page.send(json.dumps({**message, "id": number}))
        while number not in player.results:
            await player.receive()
        result = player.results[number]
        return result["error"] and result["error"]["code"]

    async def say(player: Player, text: str, to: int | None = None) -> str | None:
        return await send(player, {"type": "say", "to": to, "text": text})

    async def react(player: Player, target: str, number: int, emoji: str | None) -> str | None:
        return await send(player, {"type": "react", "target": target, "target_id": number, "emoji": emoji})

    async def hear(player: Player, kind: str, count: int) -> list[Json]:
        while len(found := [message for message in player.other if message["type"] == kind]) < count:
            await player.receive()
        return found

    while not {0, 1} & set(seats_to_ask(anna.view)):  # type: ignore[arg-type]  # bots place their first pieces
        await anna.receive()
    before = [dict(row) for row in await server.rows("SELECT step FROM moves")]
    expect("a message", await say(anna, "  Hey,\n<b>Ben</b>!\t \u202e👨\u200d👩\u200d👧 ", 1), None)
    [first] = await hear(ben, "talk", 1)
    wanted = {"seat": 0, "to": 1, "text": "Hey, <b>Ben</b>! 👨\u200d👩\u200d👧", "new": True}
    expect("what Ben gets", {name: first[name] for name in wanted}, wanted)
    expect("Anna gets it too", (await hear(anna, "talk", 1))[0]["id"], first["id"])
    expect("a reaction to it", await react(ben, "message", first["id"], "laugh"), None)
    expect("another one", await react(ben, "message", first["id"], "sad"), None)
    expect("a reaction to an event", await react(anna, "event", 1, "clap"), None)
    expect("one that is taken back", (await react(ben, "event", 1, "wow"), await react(ben, "event", 1, None)), (None,) * 2)
    seen = [(entry["seat"], entry["target"], entry["emoji"]) for entry in await hear(anna, "reaction", 5)]
    expect("who reacted", seen[1:3] + seen[4:], [(1, "message", "sad"), (0, "event", "clap"), (1, "event", None)])
    expect("a ready sentence", await send(anna, {"type": "say", "to": 1, "ready": "sorry"}), None)
    ready = (await hear(ben, "talk", 2))[1]
    expect("it comes as a name", (ready["ready"], ready["text"], ready["to"], first["ready"]), ("sorry", None, 1, None))
    for what, error in {
        "nothing but spaces": await say(anna, "  \n "),
        "to herself": await say(anna, "Me?", 0),
        "to nobody": await say(anna, "You?", 7),
        "an event of the future": await react(anna, "event", 10_000, "wow"),
        "a message that does not exist": await react(anna, "message", 10_000, "wow"),
    }.items():
        expect(what, error, "INVALID_PARAMS")
    assert anna.page
    for strange in (
        {"type": "say", "to": None, "text": "a" * 301},
        {"type": "say", "to": None, "text": "Hi!", "ready": "sorry"},
        {"type": "say", "to": None},
        {"type": "say", "to": None, "ready": "insult"},
        {"type": "react", "target": "event", "target_id": 1, "emoji": "bomb"},
    ):
        await anna.page.send(json.dumps({**strange, "id": str(uuid.uuid4())}))
        while None not in anna.results:
            await anna.receive()
        del anna.results[None]  # type: ignore[arg-type]
    errors = [await say(ben, f"Number {number}") for number in range(12)]
    if errors[:3] != [None] * 3 or errors[-1] != "RATE_LIMITED":
        raise Failed(f"twelve messages at once: {errors}")
    expect("no move was saved for it", [dict(row) for row in await server.rows("SELECT step FROM moves")], before)

    server.kill()
    await server.start()
    again = await Player(anna.person, anna.game, 0).connect()
    old = await hear(again, "talk", 2 + errors.count(None))
    expect("the ready sentence too", (old[1]["ready"], old[1]["text"]), ("sorry", None))
    expect("after a crash", (old[0]["text"], {entry["new"] for entry in old}), (first["text"], {False}))
    kept = {(entry["seat"], entry["target"], entry["emoji"]) for entry in await hear(again, "reaction", 2)}
    expect("the last reactions", kept, {(1, "message", "sad"), (0, "event", "clap")})
    other = await Person(server, "Eve").sign_in()
    try:
        page = await other.open(anna.game)
        await page.send(json.dumps({"type": "say", "id": str(uuid.uuid4()), "to": None, "text": "Hi!"}))
        await asyncio.wait_for(page.recv(), 5)
        raise Failed("somebody who does not play here can talk")
    except ConnectionClosed:
        pass
    words = "\n".join(server.log.read_text().splitlines())
    if "Number 1" in words or "Hey, <b>" in words:
        raise Failed("the log of the server contains what people say")


CHECKS: list[tuple[str, Callable[[Server], Awaitable[None]], Json]] = [
    ("1 the start is saved", start_is_saved, {}),
    ("2 strange messages, twice the same, lost events", strange_messages, {}),
    ("3 nothing leaks", nothing_leaks, {}),
    ("4 a whole game with two crashes", whole_game, {}),
    (
        "5 pause, a bot takes over, leaving, ending",
        pause_and_absence,
        {"BOT_MIN_THINK_MS": "60", "BOT_MAX_THINK_MS": "60"},
    ),
    ("6 everybody leaves", everybody_leaves, {}),
    ("7 bots wait for the trade table", trade_table, {}),
    ("8 time limits", time_limits, {}),
    ("9 a bot answers an offer in its own turn", offer_in_its_turn, {}),
    ("10 the settings of the bots", bot_settings, {}),
    ("11 messages and reactions at the table", table_talk, {}),
]


if __name__ == "__main__":
    sys.exit(asyncio.run(run_checks("live", CHECKS)))
