"""AI bots do not live in this game, but in a service with an address of its own. This is the whole connection to it.

The service gets what one seat can see, as the browser of a person does, and answers with the next command of this seat.
The engine checks it like every other command. Whenever there is no good answer, the Medium bot plays.
"""

import asyncio
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from hashlib import sha256
from typing import Any, Literal

import httpx
import orjson

from hexgame.engine.commands import Command
from hexgame.engine.events import Event
from hexgame.engine.projection import project_event, project_view
from hexgame.engine.serialize import to_plain
from hexgame.engine.state import GameState
from hexgame.engine.version import ENGINE_VERSION
from hexgame.engine.view import SeenEvent
from hexgame.engine.words import Json
from hexgame.services.errors import ServiceError
from hexgame.settings import Settings

log = logging.getLogger(__name__)

LEVEL = "ai"  # of a bot that the service plays
PROTOCOL = 1
MOST_SEATS = 3  # at least one person plays
SHOW_AFTER_S = 0.5  # nobody has to see that a quick answer was asked for
LONGEST_COMMENT = 600

type Reason = Literal["off", "refused", "unavailable"]  # off: the owner of this server has no such service


@dataclass(frozen=True, slots=True)
class Answer:
    command: Command | None = None
    comment: str | None = None  # why. Everybody who played can read it after the game
    away: bool = False  # the service lets Medium play at the moment


type Position = tuple[object, ...]  # what an answer is for, see `position_of`


def offers_to_answer(state: GameState, seat: int) -> list[str]:
    """The offers that wait for an answer of this seat, the oldest first."""
    offers = state.trade_offers.values()
    return [offer.id for offer in offers if seat in offer.to and seat not in offer.accepted + offer.declined]


def position_of(state: GameState, seat: int) -> Position:
    """An answer to an offer stays good while others answer it. Every other answer is only for this very position."""
    if seat != state.turn.active and not state.pending and (offers := offers_to_answer(state, seat)):
        return offers[0], tuple(sorted(state.players[seat].hand.items()))
    return (state.seq,)


class AiBots:
    """The service, for all games of this server."""

    def __init__(self, settings: Settings, parse: Callable[[Json], Command | None]) -> None:
        self.problem: Reason | None = "unavailable" if settings.ai_bots_url else "off"
        self._parse, self._check_again_s = parse, settings.ai_bots_check_again_s
        self.timeout_s = settings.ai_bots_timeout_s
        logging.getLogger("httpx").setLevel(logging.WARNING)  # otherwise, every question is a line in the log
        self._http = httpx.AsyncClient(
            base_url=settings.ai_bots_url,
            headers={"Authorization": f"Bearer {settings.ai_bots_key.get_secret_value()}"},
            timeout=self.timeout_s,
        )
        self._watcher: asyncio.Task[None] | None = None

    def start(self) -> None:
        if self.problem != "off":
            self._watcher = asyncio.create_task(self._watch())

    async def close(self) -> None:
        if self._watcher:
            self._watcher.cancel()
        await self._http.aclose()

    def need(self) -> None:
        if self.problem:
            raise ServiceError("AI_UNAVAILABLE", {"reason": self.problem})

    async def ask(self, question: Json) -> Answer | None:
        """None if there is no answer. Then nobody asks again until the service has shown that it is back."""
        answer = await self._request("POST", "/v1/command", orjson.dumps(question))
        if answer is None:
            return None
        command, comment = answer.get("command"), answer.get("comment")
        return Answer(
            self._parse(command) if isinstance(command, dict) else None,
            comment.replace("\x00", "").strip()[:LONGEST_COMMENT] or None if isinstance(comment, str) else None,
            answer.get("away") is True,
        )

    async def _watch(self) -> None:
        while True:
            if self.problem and await self._request("GET", "/v1/status") is not None:
                log.info("the AI service answers")
                self.problem = None
            await asyncio.sleep(self._check_again_s)

    async def _request(self, method: str, path: str, content: bytes | None = None) -> Json | None:
        try:
            answer = await self._http.request(method, path, content=content)
            answer.raise_for_status()
            data: Any = answer.json()
        except httpx.HTTPStatusError as problem:
            status = problem.response.status_code
            self._broken("refused" if status in (401, 402, 403) else "unavailable", f"status {status}")
            return None
        except (httpx.HTTPError, httpx.InvalidURL, ValueError) as problem:
            self._broken("unavailable", type(problem).__name__)
            return None
        if not isinstance(data, dict):
            self._broken("unavailable", "a strange answer")
            return None
        return data

    def _broken(self, problem: Reason, why: str) -> None:
        if self.problem != problem:
            log.warning("the AI service does not play: %s, %s", problem, why)
        self.problem = problem


class AiSeats:
    """The seats of one game that the service plays. It keeps nothing in mind for us: every question says everything."""

    def __init__(self, bots: AiBots, tell: Callable[[], None]) -> None:
        self._bots, self._tell = bots, tell  # `tell`: when a seat begins or ends to think, or its bot goes away
        self.thinking: set[int] = set()  # seats that the pages show as thinking
        self._away: dict[int, bool] = {}  # what the pages know
        self._events: dict[int, list[SeenEvent]] = {}
        self._efforts: dict[int, str] = {}  # how hard each seat thinks, as the host chose it
        self._questions: dict[int, asyncio.Task[None]] = {}  # the last one of every seat
        self._asked_at: dict[int, float] = {}
        self._answers: dict[int, tuple[Position, Answer]] = {}  # not used yet

    def __contains__(self, seat: int) -> bool:
        return seat in self._events

    def is_away(self, seat: int) -> bool:
        return self._away.get(seat, False)

    def load(self, seats: dict[int, str], secret: int | None, map: Json, events: list[tuple[int, Event]]) -> None:
        # The service has to know which questions belong together, but not which game of ours it is.
        self._game = sha256(f"game {secret}".encode()).hexdigest()[:24]
        self._map = map
        self._efforts, self._events = seats, {seat: [] for seat in seats}
        self._away = {seat: self._away.get(seat, False) or self._bots.problem is not None for seat in seats}
        self.see(events)

    def see(self, events: list[tuple[int, Event]]) -> None:
        """Every seat learns what a person in its place would learn."""
        for seat, seen in self._events.items():
            seen += [entry for seq, event in events if (entry := project_event(event, seat, seq))]

    def ask(self, state: GameState, seat: int, offers_left: int) -> asyncio.Task[None] | None:
        """Ask for the next command of this seat, if the answer is not there yet. Several seats can be asked at once.

        Returns the question that has to be waited for, or None if `take` has the answer.
        """
        if (open_one := self._questions.get(seat)) and not open_one.done():
            return open_one  # also if it is about an old position: one question of a seat after another
        if self.has_answer(state, seat):
            return None
        self._asked_at[seat] = time.monotonic()
        question = self._question(state, seat, offers_left) if self._bots.problem is None else None
        task = self._questions[seat] = asyncio.create_task(self._think(seat, position_of(state, seat), question))
        return task

    def has_answer(self, state: GameState, seat: int) -> bool:
        """Also if the answer is that there is none. Then the Medium bot plays."""
        found = self._answers.get(seat)
        return found is not None and found[0] == position_of(state, seat)

    def asked_at(self, seat: int) -> float:
        return self._asked_at[seat]

    def open_questions(self) -> list[asyncio.Task[None]]:
        return [task for task in self._questions.values() if not task.done()]

    def stop(self) -> list[asyncio.Task[None]]:
        """Nobody waits for the answers. The questions come again later."""
        tasks = self.open_questions()
        for task in tasks:
            task.cancel()
        return tasks

    def take(self, state: GameState, seat: int) -> Answer:
        """The answer, but only for the position that was asked about, and only once."""
        found = self._answers.pop(seat, None)
        return found[1] if found and found[0] == position_of(state, seat) else Answer()

    async def _think(self, seat: int, position: Position, question: Json | None) -> None:
        answer, away = Answer(), True
        try:
            if question is not None:
                asking = asyncio.create_task(self._bots.ask(question))
                try:
                    if not (await asyncio.wait({asking}, timeout=SHOW_AFTER_S))[0]:
                        self.thinking.add(seat)
                        self._tell()
                    if found := await asking:
                        answer, away = found, found.away
                finally:
                    asking.cancel()
                    if seat in self.thinking:
                        self.thinking.discard(seat)
                        self._tell()
        except Exception:
            log.exception("the AI service failed, seat %s", seat)
        self._answers[seat] = position, answer
        if self._away[seat] != away:
            self._away[seat] = away
            self._tell()

    def _question(self, state: GameState, seat: int, offers_left: int) -> Json:
        return {
            "protocol": PROTOCOL,
            "engine": ENGINE_VERSION,
            "game": self._game,
            "seat": seat,
            "seq": state.seq,
            "offers_left": offers_left,
            "answer_within_s": self._bots.timeout_s,
            "effort": self._efforts[seat],
            "map": self._map,
            "view": to_plain(project_view(state, seat)),
            "events": list(self._events[seat]),
        }
