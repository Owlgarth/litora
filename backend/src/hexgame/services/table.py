"""The table of one game: what people write to each other, and their emojis on messages and on events.

They are not moves, and they are only for people: bots read none of it, and they write none of it.
"""

import time
from collections import defaultdict, deque
from collections.abc import Hashable
from dataclasses import dataclass
from typing import Literal, get_args
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.database import insert_into
from hexgame.db.tables import TableMessage, TableReaction
from hexgame.services.errors import ServiceError

type Target = Literal["event", "message"]
type Ready = Literal["take", "sorry", "truce"]  # sentences that every page has in its own language
READY: tuple[Ready, ...] = get_args(Ready.__value__)
type Emoji = Literal[
    "deal",
    "heart",
    "cheers",
    "thanks",
    "clap",
    "smile",
    "laugh",
    "wink",
    "cool",
    "wow",
    "think",
    "sad",
    "angry",
    "revenge",
    "swords",
    "devil",
    "watching",
    "down",
]
EMOJIS: tuple[Emoji, ...] = get_args(Emoji.__value__)


@dataclass(frozen=True, slots=True)
class Message:
    id: int
    seat: int
    to: int | None  # who is meant. Everybody reads it in any case
    seq: int  # it was said after this event
    text: str | None
    ready: Ready | None  # in place of the text


@dataclass(frozen=True, slots=True)
class Reaction:
    seat: int
    target: Target
    target_id: int  # the number of the event, or the ID of the message
    emoji: Emoji | None  # None: taken back
    seq: int


type Entry = Message | Reaction

LONGEST_TEXT = 300
KEPT = 200  # entries for a page that opens later
MOST, IN_SECONDS = 8, 15.0  # of one person
JOINER = "\u200d"  # holds the parts of some emojis together


class Speed:
    """Nobody can write too much at once. Counted for each seat of a game, or for each person."""

    def __init__(self) -> None:
        self._times: defaultdict[Hashable, deque[float]] = defaultdict(lambda: deque(maxlen=MOST))

    def check(self, who: Hashable) -> None:
        times, now = self._times[who], time.monotonic()
        if len(times) == MOST and now - times[0] < IN_SECONDS:
            raise ServiceError("RATE_LIMITED")
        times.append(now)


class Table:
    def __init__(self, game_id: UUID) -> None:
        self._game_id = game_id
        self.entries: list[Entry] = []  # in order. A reaction that was changed or taken back is not here any more
        self._speed = Speed()

    async def load(self, db: AsyncSession) -> None:
        messages = await db.scalars(
            select(TableMessage)
            .where(TableMessage.game_id == self._game_id)
            .order_by(TableMessage.id.desc())
            .limit(KEPT)
        )
        reactions = await db.scalars(
            select(TableReaction)
            .where(TableReaction.game_id == self._game_id)
            .order_by(TableReaction.created_at.desc())
            .limit(KEPT)
        )
        found = [(row.created_at, _message(row)) for row in messages] + [
            (row.created_at, _reaction(row)) for row in reactions
        ]
        self.entries = [entry for _, entry in sorted(found, key=lambda pair: pair[0])]

    @property
    def messages(self) -> list[Message]:
        return [entry for entry in self.entries if isinstance(entry, Message)]

    # --- Saving: in the transaction of the caller. `add` only when it has succeeded ---

    async def save_message(
        self, db: AsyncSession, seat: int, to: int | None, seq: int, text: str | None, ready: Ready | None
    ) -> Message:
        row = TableMessage(game_id=self._game_id, seat=seat, to_seat=to, at_seq=seq, text=text, ready=ready)
        db.add(row)
        await db.flush()
        return _message(row)

    async def save_reaction(self, db: AsyncSession, reaction: Reaction) -> None:
        """One reaction for each player and thing. A new one takes the place of the old one."""
        key = {
            "game_id": self._game_id,
            "seat": reaction.seat,
            "target": reaction.target,
            "target_id": reaction.target_id,
        }
        if reaction.emoji is None:
            if row := await db.get(TableReaction, tuple(key.values())):
                await db.delete(row)
            return
        new = {"emoji": reaction.emoji, "at_seq": reaction.seq}
        query = insert_into(db, TableReaction).values(**key, **new)
        await db.execute(query.on_conflict_do_update(index_elements=list(key), set_=new))

    def add(self, entry: Entry) -> None:
        if isinstance(entry, Reaction):
            same = (entry.seat, entry.target, entry.target_id)
            self.entries = [
                old
                for old in self.entries
                if not isinstance(old, Reaction) or (old.seat, old.target, old.target_id) != same
            ]
            if entry.emoji is None:
                return
        self.entries = [*self.entries, entry][-2 * KEPT :]

    # --- What people send ---

    def check_speed(self, seat: int) -> None:
        """Nobody can flood the table."""
        self._speed.check(seat)

    def check_target(self, target: Target, target_id: int, seq: int) -> None:
        if target == "event" and not 1 <= target_id <= seq:
            raise ServiceError("INVALID_PARAMS")
        if target == "message" and all(message.id != target_id for message in self.messages):
            raise ServiceError("INVALID_PARAMS")


def clean(text: str) -> str:
    """One line, without control characters."""
    text = " ".join("".join(letter if letter.isprintable() or letter == JOINER else " " for letter in text).split())
    if not 1 <= len(text) <= LONGEST_TEXT:
        raise ServiceError("INVALID_PARAMS")
    return text


def _message(row: TableMessage) -> Message:
    ready = next((name for name in READY if name == row.ready), None)
    return Message(row.id, row.seat, row.to_seat, row.at_seq, row.text, ready)


def _reaction(row: TableReaction) -> Reaction:
    target: Target = "event" if row.target == "event" else "message"
    return Reaction(row.seat, target, row.target_id, _emoji(row.emoji), row.at_seq)


def _emoji(name: str) -> Emoji | None:
    return next((emoji for emoji in EMOJIS if emoji == name), None)
