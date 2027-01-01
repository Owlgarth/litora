"""Running games. Every move is saved first, and only then does anybody hear of it."""

import asyncio
import logging
import random
import time
from collections import Counter, OrderedDict
from collections.abc import Awaitable, Callable
from contextlib import suppress
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from functools import partial
from typing import Any, Literal, Protocol, cast
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.bots.runner import POLICIES, choose_command, safe_default, seats_to_ask
from hexgame.db.database import Database
from hexgame.db.tables import Game
from hexgame.engine.commands import (
    Command,
    EndGame,
    ForceEndTurn,
    ProposeTrade,
    ResignSeat,
    RollDice,
    SetController,
    SystemCommand,
)
from hexgame.engine.context import Rng
from hexgame.engine.engine import Done, Rejected, handle_command, handle_system_command
from hexgame.engine.events import Event
from hexgame.engine.invariants import check_invariants
from hexgame.engine.projection import map_shape, project_event, project_view
from hexgame.engine.rng import GameRng
from hexgame.engine.serialize import to_plain
from hexgame.engine.state import GameState
from hexgame.engine.testkit.situations import PreparedRolls
from hexgame.engine.view import MapShape, SeenEvent, View
from hexgame.engine.words import Controller, Json
from hexgame.services import lobby, store, testing, tutorial
from hexgame.services.ai import AiBots, AiSeats, offers_to_answer
from hexgame.services.errors import ServiceError
from hexgame.services.store import Actor
from hexgame.services.table import Emoji, Message, Reaction, Ready, Table, Target, clean

log = logging.getLogger(__name__)

ANSWERS_TO_KEEP = 400
RESYNC_LIMIT = 200  # events. With more, a page gets everything new
FORGET_AFTER = 600  # seconds without anybody
TRY_AGAIN_AFTER = 1  # seconds, if the database does not answer
SPEEDS = {"fast": 0.3, "normal": 1.0, "slow": 2.0}  # times the usual time to think
LATE_LIMIT = 3  # times in a row, then a bot takes over (TRN-11)
DECISION_FIRST = timedelta(seconds=5)  # a turn that is over waits so long for an open decision

type Fields = dict[str, Any]  # columns of a table and their new values
type Deadlines = dict[TimerKind, datetime | None]

# What is saved for a seat when a bot takes over, and when the person is back
BOT_PLAYS: Fields = {"controller": "bot", "bot_difficulty": "easy"}
PERSON_PLAYS: Fields = {"controller": "human", "bot_difficulty": None}


@dataclass(frozen=True, slots=True)
class Outcome:
    """What a person learns about their command."""

    ok: bool
    code: str = ""
    details: Json = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class PlayerInfo:
    seat: int
    name: str
    color: str
    controller: Controller
    online: bool
    can_return: bool  # a bot plays for this person at the moment
    away: bool  # an AI bot for which the Medium bot plays at the moment
    thinking: bool  # the AI service has been asked, and the answer is not there yet


type TimerKind = Literal["turn", "decision"]


class Page(Protocol):
    """An open page. These functions never wait: a slow connection must not hold up the game."""

    def welcome(self, seat: int, seq: int, view: View, shape: MapShape, players: list[PlayerInfo]) -> None: ...
    def update(self, from_seq: int, to_seq: int, events: list[SeenEvent], view: View) -> None: ...
    def presence(self, players: list[PlayerInfo]) -> None: ...
    def timer(self, kind: TimerKind, deadline: datetime | None) -> None: ...
    def table(self, entry: Message | Reaction, *, new: bool) -> None: ...


@dataclass(slots=True, eq=False)
class Connection:
    seat: int
    user_id: UUID
    page: Page
    table_open: bool = False  # this person puts an offer together


class LiveGame:
    """One running game in memory. The database is right, this is a copy of it."""

    def __init__(self, game_id: UUID, db: Database, think_ms: tuple[int, int], ai: AiBots) -> None:
        self.id = game_id
        self.connections: list[Connection] = []
        self.last_used = time.monotonic()
        self._db = db
        self._think_ms = think_ms
        # Commands of people, moves of bots and everything else go through this one door, one after another.
        self._lock = asyncio.Lock()
        self._answers: OrderedDict[tuple[int, UUID], Outcome] = OrderedDict()
        self._stale = False  # saving failed, so the copy has to be read again
        self._table = Table(game_id)
        self._ai = AiSeats(ai, self._tell_presence)
        self._bots: asyncio.Task[None] | None = None
        self._clock: asyncio.Task[None] | None = None
        self._time_changed = asyncio.Event()  # a deadline is different, so the clock looks again
        self._people_changed = asyncio.Event()  # a trade table, an answer or a connection
        self._bots_stopped = False  # only in test games
        self._late: Counter[int] = Counter()  # how often in a row a seat was too late
        self._wait_turn, self._wait_left = 0, 0.0  # how long the bots still wait for people in this turn
        self._offer_turn, self._offers_made = 0, 0  # by the active bot in this turn

    async def load(self, db: AsyncSession) -> None:
        game, seats = await lobby.load(db, self.id, change=False)
        if game.status == "lobby":
            raise ServiceError("GAME_NOT_STARTED")
        assert game.rng_seed is not None
        self.state: GameState = await store.load_state(db, game)
        self.shape = map_shape(self.state.topo)
        self._step = game.head_step
        self._seed = game.rng_seed
        self._is_test = game.is_test
        self._script = tutorial.script() if game.scenario_id == lobby.TUTORIAL else None
        rolls = self._script.rolls_from(self.state) if self._script else await testing.prepared_rolls(db, game)
        self._rng: Rng = PreparedRolls(tuple(rolls), self._seed) if rolls else GameRng(self._seed)
        self._bot_seed = game.bot_seed
        self._host = game.host_user_id
        self._timers = game.timers
        self._bot_options = lobby.bot_options(game)
        self._deadlines: Deadlines = {"turn": game.turn_deadline, "decision": game.decision_deadline}
        self._users = [seat.user_id for seat in seats]
        self._names = [seat.display_name or "" for seat in seats]
        self._colors = [seat.color_key or "" for seat in seats]
        await self._table.load(db)
        ai = {seat.seat: seat.bot_effort for seat in seats if seat.bot_effort}  # only an AI bot has one
        # They need the whole game, and it is long. The other bots do not.
        events = await store.events_after(db, self.id, 0, None) if ai else []
        self._ai.load(ai, game.bot_seed, game.scenario_def, events)

    async def close(self) -> None:
        tasks = [task for task in (self._bots, self._clock) if task]
        for task in tasks:
            task.cancel()
        tasks += self._ai.stop()
        await asyncio.gather(*tasks, return_exceptions=True)

    # --- Who is there ---

    def seat_of(self, user_id: UUID) -> int:
        if user_id not in self._users:
            raise ServiceError("NOT_IN_GAME")
        return self._users.index(user_id)

    def online(self) -> set[UUID]:
        return {connection.user_id for connection in self.connections}

    def players(self) -> list[PlayerInfo]:
        online = {connection.seat for connection in self.connections}
        return [
            PlayerInfo(
                seat=seat,
                name=self._names[seat],
                color=self._colors[seat],
                controller=player.controller,
                online=self._users[seat] is None or seat in online,
                can_return=self._users[seat] is not None and player.controller == "bot" and not player.resigned,
                away=self._ai.is_away(seat),
                thinking=seat in self._ai.thinking,
            )
            for seat, player in enumerate(self.state.players)
        ]

    async def connect(self, user_id: UUID, page: Page) -> Connection:
        """First the whole position, and only then the changes. The lock makes sure that no move is lost between."""
        async with self._lock:
            connection = Connection(self.seat_of(user_id), user_id, page)
            if self.paused:  # after a pause, everybody gets the full time again
                self._deadlines = self._new_deadlines(None, self.state)
            self._welcome(connection)
            self.connections.append(connection)
            self._tell_presence()
            self._tell_timers([connection])
            for entry in self._table.entries:
                connection.page.table(entry, new=False)
        self._start_clock()
        self._wake_bots()
        return connection

    def disconnect(self, connection: Connection) -> None:
        self.connections.remove(connection)
        self.last_used = time.monotonic()
        self._time_changed.set()
        self._people_changed.set()
        self._tell_presence()
        if self.paused:
            self._ai.stop()  # nobody waits for the answers. When somebody is back, the questions come again

    async def resync(self, connection: Connection, after_seq: int) -> None:
        """A page has missed something. It gets the events again, or everything if there are too many."""
        async with self._lock:
            missing = self.state.seq - after_seq
            if after_seq < 0 or not 0 <= missing <= RESYNC_LIMIT:
                self._welcome(connection)
                return
            async with self._db.transaction() as db:
                events = await store.events_after(db, self.id, after_seq, missing)
            self._update(connection, after_seq, events)

    # --- Moves ---

    async def command(self, connection: Connection, message_id: UUID, command: Command) -> Outcome:
        """A command of a person. The same message twice is done only once."""
        seat, key = connection.seat, (connection.seat, message_id)
        async with self._lock:
            if key in self._answers:
                return self._answers[key]
            async with self._db.transaction() as db:
                done = await store.was_done(db, self.id, seat, message_id)  # perhaps before a crash
            if done:
                outcome = Outcome(True)
            elif self.state.players[seat].controller == "bot":
                outcome = Outcome(False, "FORBIDDEN")
            elif self._script and not self._script.allows(self._step, seat, command):
                outcome = Outcome(False, "TUTORIAL_OTHER_MOVE")
            else:
                outcome = await self._apply(Actor("human", seat, connection.user_id, message_id), command)
                if outcome.ok:
                    self._late[seat] = 0
            if outcome.code != "INTERNAL":
                self._answers[key] = outcome
                if len(self._answers) > ANSWERS_TO_KEEP:
                    self._answers.popitem(last=False)
        self._wake_bots()
        return outcome

    async def _apply(
        self,
        actor: Actor,
        command: Command | SystemCommand,
        game_fields: Fields | None = None,
        seat_fields: dict[int, Fields] | None = None,
    ) -> Outcome:
        """The only way to change a game. Call it with the lock. The fields are saved together with the move."""
        if self._stale and not await self._with_database(self._read_again):
            return Outcome(False, "INTERNAL")
        plain = {"kind": command.kind, **cast(Json, to_plain(command))}
        if isinstance(command, ResignSeat | SetController | ForceEndTurn | EndGame):
            result = handle_system_command(self.state, command, self._rng)
        else:
            assert actor.seat is not None
            result = handle_command(self.state, actor.seat, command, self._rng)
        if isinstance(result, Rejected):
            code, rule = str(result.code), result.rule
            await self._with_database(lambda db: store.save_rejected(db, self.id, self._step, actor, plain, code, rule))
            return Outcome(False, code, result.details | ({"rule": rule} if rule else {}))
        return await self._save(actor, plain, result, game_fields, seat_fields)

    async def _save(
        self,
        actor: Actor,
        plain: Json,
        result: Done,
        game_fields: Fields | None = None,
        seat_fields: dict[int, Fields] | None = None,
    ) -> Outcome:
        """Save first, and then tell everybody. Call it with the lock."""
        if broken := check_invariants(result.state):
            log.error("invariant broken in game %s after step %s, %s: %s", self.id, self._step, plain["kind"], broken)
            return Outcome(False, "INTERNAL")
        deadlines = self._new_deadlines(self.state, result.state)
        move = store.NewMove(
            step=self._step + 1,
            before=self.state,
            after=result.state,
            events=result.events,
            command=plain,
            actor=actor,
            turn_deadline=deadlines["turn"],
            decision_deadline=deadlines["decision"],
            game_fields=game_fields or {},
            seat_fields=seat_fields or {},
        )
        if not await self._with_database(lambda db: store.append(db, self.id, move)):
            return Outcome(False, "INTERNAL")
        old = self.state.seq
        self.state, self._step, self._deadlines = result.state, move.step, deadlines
        events = list(enumerate(result.events, old + 1))
        self._ai.see(events)
        self._tell(old, events)
        self._ask_about_offers()
        return Outcome(True)

    async def _with_database(self, work: Callable[[AsyncSession], Awaitable[None]]) -> bool:
        """If saving fails for any reason, nobody knows what is in the database. So read it again before going on."""
        try:
            async with self._db.transaction() as db:
                await work(db)
        except Exception:
            log.exception("saving failed in game %s after step %s", self.id, self._step)
            self._stale = True
            return False
        return True

    async def _read_again(self, db: AsyncSession) -> None:
        old = self.state.seq
        await self.load(db)
        self._stale = False
        self._tell(old, await store.events_after(db, self.id, old, self.state.seq - old))

    # --- The table: messages between people, and emojis. They are not moves, so they need no lock ---

    async def say(self, connection: Connection, to: int | None, text: str | None, ready: Ready | None) -> None:
        """Either a text or a ready sentence."""
        seat = self._need_player(connection.user_id)
        text = None if text is None else clean(text)
        if to is not None and (to == seat or not 0 <= to < len(self._users)):
            raise ServiceError("INVALID_PARAMS")
        self._table.check_speed(seat)
        async with self._db.transaction() as db:
            message = await self._table.save_message(db, seat, to, self.state.seq, text, ready)
        self._table.add(message)
        self._tell_table(message)

    async def react(self, connection: Connection, target: Target, target_id: int, emoji: Emoji | None) -> None:
        seat = self._need_player(connection.user_id)
        self._table.check_target(target, target_id, self.state.seq)
        self._table.check_speed(seat)
        reaction = Reaction(seat, target, target_id, emoji, self.state.seq)
        async with self._db.transaction() as db:
            await self._table.save_reaction(db, reaction)
        self._table.add(reaction)
        self._tell_table(reaction)

    def _tell_table(self, entry: Message | Reaction) -> None:
        for connection in self.connections:
            self._safely(connection, partial(connection.page.table, entry, new=True))

    # --- Leaving, coming back and ending ---

    async def give_to_bot(self, user_id: UUID, seat: int) -> None:
        """TRN-12: a bot stands in for somebody who is offline. The host decides, or anybody if the host is away."""
        async with self._lock:
            self._need_player(user_id)
            if user_id != self._host and self._host in self.online():
                raise ServiceError("FORBIDDEN")
            if seat >= len(self._users):
                raise ServiceError("NOT_FOUND")
            user = self._users[seat]
            if user is None or user in self.online():
                raise ServiceError("FORBIDDEN")
            await self._system(user_id, SetController(seat, "bot", "offline"), seat_fields={seat: BOT_PLAYS})
        self._wake_bots()

    async def take_back(self, user_id: UUID) -> None:
        async with self._lock:
            seat = self._need_player(user_id)
            if self.state.players[seat].controller == "bot":
                await self._system(user_id, SetController(seat, "human", "returned"), seat_fields={seat: PERSON_PLAYS})
                self._late[seat] = 0

    async def leave(self, user_id: UUID) -> None:
        """TRN-12: for good. VP-13: without people, the game is over."""
        async with self._lock:
            seat = self._need_player(user_id)
            players = enumerate(zip(self._users, self.state.players, strict=True))
            others = [other for other, (user, player) in players if user and other != seat and not player.resigned]
            host = self._host
            if user_id == host and others:
                host = cast(UUID, self._users[min(others, key=self._is_away)])
            await self._system(
                user_id,
                ResignSeat(seat),
                game_fields={"host_user_id": host},
                seat_fields={seat: BOT_PLAYS | {"resigned_at": datetime.now(UTC)}},
            )
            self._host = host
            if not others:
                await self._system(None, EndGame("no_players"))
        self._wake_bots()

    async def end(self, user_id: UUID) -> None:
        """VP-13: the host ends the game without a winner."""
        async with self._lock:
            self.seat_of(user_id)
            if user_id != self._host:
                raise ServiceError("FORBIDDEN")
            await self._system(user_id, EndGame("ended_by_host"))

    async def change_bots(self, user_id: UUID, changes: Json) -> None:
        """The host sets how the bots play. This is not a move: it is not among the saved commands."""
        saved: list[Game] = []

        async def save(db: AsyncSession) -> None:
            game, _ = await lobby.load(db, self.id)
            lobby.use_bot_options(game, changes)
            saved.append(game)

        async with self._lock:
            self.seat_of(user_id)
            if user_id != self._host or self.state.turn.phase == "GAME_OVER":
                raise ServiceError("FORBIDDEN")
            if not await self._with_database(save):
                raise ServiceError("INTERNAL")
            self._timers, self._bot_options = saved[0].timers, lobby.bot_options(saved[0])

    def report(self, user_id: UUID, text: str) -> None:
        """Somebody found a mistake. The game and the step are enough to look at the position again."""
        log.warning(
            "problem reported in game %s, step %s, seat %s: %r", self.id, self._step, self.seat_of(user_id), text
        )

    def _is_away(self, seat: int) -> bool:
        return self._users[seat] not in self.online() or self.state.players[seat].controller == "bot"

    def _need_player(self, user_id: UUID) -> int:
        """The seat of somebody who has not left for good."""
        seat = self.seat_of(user_id)
        if self.state.players[seat].resigned:
            raise ServiceError("FORBIDDEN")
        return seat

    async def _system(
        self,
        user_id: UUID | None,
        command: SystemCommand,
        game_fields: Fields | None = None,
        seat_fields: dict[int, Fields] | None = None,
    ) -> None:
        outcome = await self._apply(Actor("system", user_id=user_id), command, game_fields, seat_fields)
        if not outcome.ok:
            raise ServiceError(outcome.code, outcome.details)

    # --- Testing ---

    async def test_change(self, user_id: UUID, change: str, data: Json) -> None:
        """What the testing menu can do. Real games refuse it."""
        async with self._lock:
            self.seat_of(user_id)
            if not self._is_test:
                raise ServiceError("FORBIDDEN")
            if change == "next_roll":
                self._rng = PreparedRolls((testing.roll(data),), self._seed)
            elif change == "pause_bots":
                self._bots_stopped = testing.switch(data)
            else:
                if self._stale and not await self._with_database(self._read_again):
                    raise ServiceError("INTERNAL")
                done = testing.change(self.state, change, data)
                plain = {"kind": "test_change", "change": change, "data": data}
                outcome = await self._save(Actor("system", user_id=user_id), plain, done)
                if not outcome.ok:
                    raise ServiceError(outcome.code, outcome.details)
        self._wake_bots()

    # --- Telling the pages ---

    def _tell(self, old_seq: int, events: list[tuple[int, Event]]) -> None:
        if not events:
            return
        for connection in self.connections:
            self._safely(connection, partial(self._update, connection, old_seq, events))
        if any(event.type in ("SeatControllerChanged", "SeatResigned") for _, event in events):
            self._tell_presence()
        self._tell_timers(self.connections)
        self._time_changed.set()
        self._people_changed.set()

    def _tell_presence(self) -> None:
        players = self.players()
        for connection in self.connections:
            self._safely(connection, partial(connection.page.presence, players))

    def _tell_timers(self, connections: list[Connection]) -> None:
        """Only about limits that are on."""
        for connection in connections:
            for kind, deadline in self._deadlines.items():
                if self._timers[f"{kind}_timeout_s"]:
                    self._safely(connection, partial(connection.page.timer, kind, deadline))

    def _safely(self, connection: Connection, send: Callable[[], None]) -> None:
        """A mistake with one page must not stop the game of the others: the move is already saved."""
        try:
            send()
        except Exception:
            log.exception("game %s cannot tell seat %s what happened", self.id, connection.seat)

    def _welcome(self, connection: Connection) -> None:
        view = project_view(self.state, connection.seat)
        connection.page.welcome(connection.seat, self.state.seq, view, self.shape, self.players())

    def _update(self, connection: Connection, old_seq: int, events: list[tuple[int, Event]]) -> None:
        """from_seq and to_seq count all events, also hidden ones. So a page notices if it has missed something."""
        seen = [entry for seq, event in events if (entry := project_event(event, connection.seat, seq))]
        connection.page.update(old_seq + 1, self.state.seq, seen, project_view(self.state, connection.seat))

    # --- Bots ---

    @property
    def paused(self) -> bool:
        """TRN-12: while nobody is connected, the game waits."""
        return self.state.turn.phase != "GAME_OVER" and not self.connections

    @property
    def _bots_rest(self) -> bool:
        return self.paused or self._bots_stopped

    def _wake_bots(self) -> None:
        self.last_used = time.monotonic()
        if self._bots is None or self._bots.done():
            self._bots = asyncio.create_task(self._play_bots())
            self._bots.add_done_callback(self._ended)

    def _ended(self, task: asyncio.Task[None]) -> None:
        """Nobody waits for the bots and the clock, so their mistakes would disappear silently."""
        if not task.cancelled() and (problem := task.exception()):
            log.error("bot failed in game %s, or the clock. Its task ended", self.id, exc_info=problem)

    def _bot_to_ask(self) -> int | None:
        """The first bot that has to do something. Whoever needs no time to think comes before the AI bots."""
        if self._script:
            return self._script.bot_at(self._step)
        seats = seats_to_ask(project_view(self.state, 0))
        # The active player comes last (it may end the turn, and with it all offers), unless there are decisions.
        waiting, last = (seats, []) if self.state.pending else (seats[:-1], seats[-1:])

        def slowness(seat: int) -> int:
            return 0 if seat not in self._ai else 1 if self._ai.has_answer(self.state, seat) else 2

        for seat in [*sorted(waiting, key=slowness), *last]:
            if self.state.players[seat].controller == "bot":
                return seat
        return None

    async def _play_bots(self) -> None:
        """Runs as long as a bot has something to do. After every move of a person, it starts again."""
        while not self._bots_rest and (seat := self._bot_to_ask()) is not None:
            self._ask_about_offers()
            if self._waits_for_people(seat):
                await self._wait_for_people()
                continue
            started = time.monotonic()
            if seat in self._ai:
                await self._wait_for_ai(seat)
                if self._bots_rest or not self._ai.has_answer(self.state, seat):
                    continue  # perhaps another seat has its answer by now
                started = self._ai.asked_at(seat)
            seq = self.state.seq
            pause = random.uniform(*self._think_ms) / 1000 * SPEEDS[self._bot_options["speed"]]
            await asyncio.sleep(max(0, pause - (time.monotonic() - started)))
            async with self._lock:
                # Something else can have happened in the meantime.
                if self._bots_rest or self.state.seq != seq or self._waits_for_people(seat):
                    continue
                if self._bot_to_ask() != seat:
                    continue
                outcome = await self._move_bot(seat)
            if not outcome.ok:
                if not self._stale:
                    return  # even the safe default is refused. The log has the story
                await asyncio.sleep(TRY_AGAIN_AFTER)

    def _ask_about_offers(self) -> None:
        """TRD-13: every AI bot that has an offer to answer begins to think at once, not one after another."""
        turn = self.state.turn
        if self._bots_rest or turn.phase != "ACTION" or self.state.pending:
            return
        for seat, player in enumerate(self.state.players):
            thinks = seat != turn.active and seat in self._ai and player.controller == "bot"
            if thinks and offers_to_answer(self.state, seat):
                self._ai.ask(self.state, seat, self._offers_left())

    async def _wait_for_ai(self, seat: int) -> None:
        """Until this seat or another one has its answer, or until something has happened.

        Without the lock: people can trade, look around and connect while the service thinks.
        """
        if self._ai.ask(self.state, seat, self._offers_left()) is None:
            return
        self._people_changed.clear()
        happened = asyncio.create_task(self._people_changed.wait())
        try:
            await asyncio.wait({happened, *self._ai.open_questions()}, return_when=asyncio.FIRST_COMPLETED)
        finally:
            happened.cancel()

    async def _move_bot(self, seat: int, kind: Literal["bot", "timeout"] = "bot") -> Outcome:
        """The bot of this seat moves, or the Easy bot for a person who was too late."""
        if self._script and (move := self._script.move_at(self._step)):
            return await self._apply(Actor(kind, seat), move.command)
        view, topo = project_view(self.state, seat), self.state.topo
        if seat in self._ai and (outcome := await self._move_ai(kind, seat)):
            return outcome
        level = self.state.players[seat].difficulty or "easy"
        if level not in POLICIES:
            level = "medium"  # stands in for a bot that does not play here
        seed = f"{self._bot_seed}|{seat}|{self.state.seq}"
        command, problem = choose_command(level, view, topo, seed, self._offers_left())
        if problem is None:
            outcome = await self._apply(Actor(kind, seat), command)
            if outcome.ok and isinstance(command, ProposeTrade):
                self._offers_made += 1
            if outcome.ok or self._stale:
                return outcome
            problem = f"{command.kind} is refused: {outcome.code} {outcome.details}"
        log.error("bot failed in game %s, step %s, seat %s: %s", self.id, self._step, seat, problem)
        return await self._apply(Actor(kind, seat, meta={"fallback": True}), safe_default(view, topo))

    async def _move_ai(self, kind: Literal["bot", "timeout"], seat: int) -> Outcome | None:
        """The command of the AI service. None if there is none, or if the engine refuses it."""
        answer = self._ai.take(self.state, seat)
        if answer.command is None:
            return None
        meta = {"comment": answer.comment} if answer.comment else None
        outcome = await self._apply(Actor(kind, seat, meta=meta), answer.command)
        if outcome.ok and isinstance(answer.command, ProposeTrade):
            self._offers_made += 1
        if outcome.ok or self._stale:
            return outcome
        log.warning("game %s: %s of the AI service is refused: %s", self.id, answer.command.kind, outcome.code)
        return None

    def _offers_left(self) -> int:
        """The view shows only open offers, so somebody has to count them. After a restart, the count begins again."""
        if self._offer_turn != self.state.turn.number:
            self._offer_turn, self._offers_made = self.state.turn.number, 0
        allowed: int = self._bot_options["offers_per_turn"]
        return allowed - self._offers_made

    # --- Bots wait for people who trade ---

    def set_table(self, connection: Connection, is_open: bool) -> None:
        connection.table_open = is_open
        self._people_changed.set()

    def _waits_for_people(self, seat: int) -> bool:
        """The active bot waits while somebody puts an offer together or thinks about an offer of this bot."""
        turn = self.state.turn
        if self._script or seat != turn.active or turn.phase != "ACTION" or self.state.pending:
            return False
        offers = self.state.trade_offers.values()
        if any(seat in set(offer.to) - set(offer.accepted) - set(offer.declined) for offer in offers):
            return False  # somebody waits for an answer of this bot, and their trade table stays open
        if self._wait_turn != turn.number:
            self._wait_turn, self._wait_left = turn.number, float(self._timers["trade_wait_s"])
        here = {connection.seat for connection in self.connections}
        thinking = any(
            offer.seat == seat and here & (set(offer.to) - set(offer.accepted) - set(offer.declined))
            for offer in offers
        )
        return self._wait_left > 0 and (thinking or any(connection.table_open for connection in self.connections))

    async def _wait_for_people(self) -> None:
        """Until something changes, or until the time for this turn is used up."""
        self._people_changed.clear()
        started = time.monotonic()
        with suppress(TimeoutError):
            await asyncio.wait_for(self._people_changed.wait(), self._wait_left)
        self._wait_left -= time.monotonic() - started

    # --- Time limits (TRN-11) ---

    def _new_deadlines(self, before: GameState | None, after: GameState) -> Deadlines:
        """A new turn and new decisions get the full time. Without `before`, everything counts as new."""
        if after.turn.number == 0 or after.turn.phase == "GAME_OVER":
            return {"turn": None, "decision": None}
        known = _open_decisions(before) if before else set()
        now_open = _open_decisions(after)
        return {
            "turn": self._deadline("turn", before is None or before.turn.number != after.turn.number),
            "decision": self._deadline("decision", bool(now_open - known)) if now_open else None,
        }

    def _deadline(self, kind: TimerKind, is_new: bool) -> datetime | None:
        limit = self._timers[f"{kind}_timeout_s"]
        if not limit:
            return None
        old = self._deadlines[kind]
        return datetime.now(UTC) + timedelta(seconds=limit) if is_new or old is None else old

    def _start_clock(self) -> None:
        self._time_changed.set()
        if self._clock is None or self._clock.done():
            self._clock = asyncio.create_task(self._watch_time())
            self._clock.add_done_callback(self._ended)

    async def _watch_time(self) -> None:
        """Sleeps until the next deadline. Every move wakes it up, because the deadlines may be different then."""
        while self.state.turn.phase != "GAME_OVER":
            self._time_changed.clear()
            deadlines = [] if self.paused else [deadline for deadline in self._deadlines.values() if deadline]
            left = (min(deadlines) - datetime.now(UTC)).total_seconds() if deadlines else None
            try:
                await asyncio.wait_for(self._time_changed.wait(), left)
            except TimeoutError:
                seq = self.state.seq
                async with self._lock:
                    await self._time_is_over()
                self._wake_bots()
                if self.state.seq == seq:  # not possible at the moment, for example without the database
                    await asyncio.sleep(TRY_AGAIN_AFTER)

    async def _time_is_over(self) -> None:
        """Look again first: somebody may have moved just before."""
        now, turn = datetime.now(UTC), self.state.turn
        if self.paused or turn.phase == "GAME_OVER":
            return
        if (deadline := self._deadlines["decision"]) and deadline <= now:
            await self._answer_for_people()
        elif (deadline := self._deadlines["turn"]) and deadline <= now:
            asked = {decision.seat for decision in self.state.pending if decision.answer is None}
            # A decision has a limit of its own. If that is off, a decision of the active player belongs to the turn.
            if asked and (self._timers["decision_timeout_s"] or turn.active not in asked):
                self._extend_turn()
            else:
                await self._end_turn_for(turn.active)

    def _extend_turn(self) -> None:
        self._deadlines["turn"] = datetime.now(UTC) + DECISION_FIRST
        self._tell_timers(self.connections)

    async def _answer_for_people(self) -> None:
        for name in sorted(_open_decisions(self.state)):
            seat = next((d.seat for d in self.state.pending if d.id == name and d.answer is None), None)
            if seat is None:
                continue
            if not (await self._move_bot(seat, "timeout")).ok:
                return
            await self._was_late(seat)

    async def _end_turn_for(self, seat: int) -> None:
        """Roll if necessary, answer what follows, and end the turn."""
        number, actor = self.state.turn.number, Actor("timeout", seat)
        must_roll = self.state.turn.phase == "TURN_START" and not self.state.pending
        if must_roll and not (await self._apply(actor, RollDice())).ok:
            return
        while self.state.turn.number == number and self.state.pending:
            if all(decision.seat != seat or decision.answer is not None for decision in self.state.pending):
                self._extend_turn()  # other players have to decide first
                return
            if not (await self._move_bot(seat, "timeout")).ok:
                return
        must_end = self.state.turn.number == number and self.state.turn.phase == "ACTION"
        if must_end and not (await self._apply(actor, ForceEndTurn())).ok:
            return
        await self._was_late(seat)

    async def _was_late(self, seat: int) -> None:
        if self.state.turn.phase == "GAME_OVER" or self.state.players[seat].controller == "bot":
            return
        self._late[seat] += 1
        if self._late[seat] >= LATE_LIMIT:
            self._late[seat] = 0
            await self._apply(Actor("system"), SetController(seat, "bot", "timeouts"), seat_fields={seat: BOT_PLAYS})


def _open_decisions(state: GameState) -> set[str]:
    return {decision.id for decision in state.pending if decision.answer is None}


class LiveGames:
    """All games that somebody plays at the moment."""

    def __init__(self, db: Database, think_ms: tuple[int, int], ai: AiBots) -> None:
        self._db = db
        self._ai = ai
        self._think_ms = think_ms
        self._games: dict[UUID, LiveGame] = {}
        self._lock = asyncio.Lock()  # so that a game is never loaded twice

    async def get(self, game_id: UUID) -> LiveGame:
        async with self._lock:
            game = self._games.get(game_id)
            if game is None:
                game = LiveGame(game_id, self._db, self._think_ms, self._ai)
                async with self._db.transaction() as db:
                    await game.load(db)
                self._games[game_id] = game
            game.last_used = time.monotonic()
            return game

    def online(self, game_id: UUID) -> set[UUID]:
        game = self._games.get(game_id)
        return game.online() if game else set()

    async def forget_unused(self) -> None:
        """Games that nobody uses leave the memory. The next connection loads them again."""
        while True:
            await asyncio.sleep(FORGET_AFTER / 10)
            now = time.monotonic()
            for game_id, game in list(self._games.items()):
                if not game.connections and now - game.last_used > FORGET_AFTER:
                    del self._games[game_id]
                    await game.close()

    async def close(self) -> None:
        for game in self._games.values():
            await game.close()
