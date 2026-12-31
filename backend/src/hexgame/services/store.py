"""Save and load games. A move is one transaction, and what was saved never changes."""

import json
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Literal, cast
from uuid import UUID

import zstandard
from sqlalchemy import exists, func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.tables import Game, GameSeat, Move, RejectedCommand, Snapshot, StoredEvent
from hexgame.engine.apply import apply_event
from hexgame.engine.events import Event
from hexgame.engine.scenario import scenario_from
from hexgame.engine.scoring import compute_vp
from hexgame.engine.serialize import event_from_plain, state_from_json, state_hash, to_canonical_json, to_plain
from hexgame.engine.state import GameState, Topology
from hexgame.engine.version import ENGINE_VERSION
from hexgame.engine.words import Json
from hexgame.services.errors import ServiceError

FORMAT_VERSION = 1
SNAPSHOT_EVERY = 50  # events

type ActorKind = Literal["human", "bot", "timeout", "system"]


@dataclass(frozen=True, slots=True)
class Actor:
    """Who made a move."""

    kind: ActorKind
    seat: int | None = None
    user_id: UUID | None = None
    message_id: UUID | None = None  # made by the browser, so that the same command is done only once
    meta: Json | None = None


@dataclass(frozen=True, slots=True)
class NewMove:
    step: int
    before: GameState
    after: GameState
    events: list[Event]
    command: Json
    actor: Actor
    turn_deadline: datetime | None = None
    decision_deadline: datetime | None = None
    game_fields: dict[str, Any] = field(default_factory=dict)  # what else changes in the row of the game
    seat_fields: dict[int, dict[str, Any]] = field(default_factory=dict)  # and in the rows of the seats


# --- Saving ---


async def append(db: AsyncSession, game_id: UUID, move: NewMove) -> None:
    """Write one move with everything that belongs to it."""
    before, after = move.before, move.after
    over = after.turn.phase == "GAME_OVER"
    points = [compute_vp(after, seat) for seat in range(len(after.players))]
    saved = to_canonical_json(after)
    digest = bytes.fromhex(state_hash(after))
    fields = move.game_fields | {
        "head_step": move.step,
        "head_seq": after.seq,
        "head_state_hash": digest,
        "turn_deadline": move.turn_deadline,
        "decision_deadline": move.decision_deadline,
        "updated_at": func.now(),
    }
    if over:
        fields |= {"status": "finished", "winner_seat": after.winner, "finished_at": func.now()}
    old_step = max(move.step - 1, 0)
    changed = await db.execute(
        update(Game)
        .where(Game.id == game_id, Game.head_step == old_step, Game.head_seq == before.seq)
        .values(**fields)
        .returning(Game.id)
        .execution_options(synchronize_session=False)
    )
    if changed.one_or_none() is None:
        raise ServiceError("STALE_STATE")  # somebody else was faster
    await db.execute(
        insert(Move).values(
            game_id=game_id,
            step=move.step,
            turn_no=before.turn.number,
            phase=before.turn.phase,
            active_seat=before.turn.active,
            seat=move.actor.seat,
            actor_kind=move.actor.kind,
            user_id=move.actor.user_id,
            command_kind=move.command["kind"],
            command=move.command,
            decision_id=move.command.get("decision_id"),
            client_msg_id=move.actor.message_id,
            seq_from=before.seq + 1,
            seq_to=after.seq,
            state_hash_after=digest,
            vp_after=points,
            actor_meta=move.actor.meta,
        )
    )
    rows = [_event_row(game_id, move.step, before.seq + n, event) for n, event in enumerate(move.events, 1)]
    await db.execute(insert(StoredEvent), rows)
    if reason := _snapshot_reason(move):
        state = zstandard.ZstdCompressor(level=3).compress(saved)
        await db.execute(
            insert(Snapshot).values(
                game_id=game_id,
                step=move.step,
                seq=after.seq,
                reason=reason,
                engine_version=ENGINE_VERSION,
                format_version=FORMAT_VERSION,
                state=state,
                state_hash=digest,
                size_bytes=len(saved),
            )
        )
    changes = {seat: dict(values) for seat, values in move.seat_fields.items()}
    if over:
        for seat, rank in enumerate(ranks(points, after.winner)):
            changes.setdefault(seat, {}).update(final_vp=points[seat], final_rank=rank)
    for seat, values in changes.items():
        await db.execute(update(GameSeat).where(GameSeat.game_id == game_id, GameSeat.seat == seat).values(**values))


def _event_row(game_id: UUID, step: int, seq: int, event: Event) -> dict[str, Any]:
    seats = event.seen_by()
    return {
        "game_id": game_id,
        "seq": seq,
        "step": step,
        "type": event.type,
        "payload": to_plain(event),
        # Both stay empty if everybody sees everything. Otherwise {} means that the others see nothing.
        "visible_to": None if seats is None else list(seats),
        "public_payload": None if seats is None else to_plain(event.public() or {}),
    }


def _snapshot_reason(move: NewMove) -> str | None:
    if move.step == 0:
        return "genesis"
    if move.after.turn.phase == "GAME_OVER" or any(event.type == "TurnEnded" for event in move.events):
        return "turn_end"
    if move.before.seq // SNAPSHOT_EVERY != move.after.seq // SNAPSHOT_EVERY:
        return "interval"
    return None


def ranks(points: list[int], winner: int | None) -> list[int]:
    """VP-12: the winner is first. The others follow by points, and equal points share a rank."""
    return [
        1
        if seat == winner
        else 1 + sum(other == winner or vp > mine for other, vp in enumerate(points) if other != seat)
        for seat, mine in enumerate(points)
    ]


async def save_rejected(
    db: AsyncSession, game_id: UUID, step: int, actor: Actor, command: Json, code: str, rule: str | None
) -> None:
    db.add(
        RejectedCommand(
            game_id=game_id,
            at_step=step,
            seat=actor.seat,
            actor_kind=actor.kind,
            user_id=actor.user_id,
            command=command,
            error_code=code,
            rule_id=rule,
        )
    )


# --- Loading ---


def map_of(game: Game) -> Topology:
    return scenario_from(game.scenario_def).topo


def unpack(snapshot: Snapshot, topo: Topology) -> GameState:
    return state_from_json(zstandard.ZstdDecompressor().decompress(snapshot.state), topo)


async def load_state(db: AsyncSession, game: Game, step: int | None = None) -> GameState:
    """The position after a move, or the newest one."""
    step = game.head_step if step is None else step
    move = await db.get(Move, (game.id, step))
    if move is None:
        raise ServiceError("NOT_FOUND", {"step": step})
    snapshot = await db.scalar(
        select(Snapshot)
        .where(Snapshot.game_id == game.id, Snapshot.step <= step)
        .order_by(Snapshot.step.desc())
        .limit(1)
    )
    if snapshot is None:
        raise ServiceError("INTERNAL", {"reason": "no snapshot"})
    state = unpack(snapshot, map_of(game))
    for _, event in await events_after(db, game.id, snapshot.seq, move.seq_to - snapshot.seq):
        apply_event(state, event)
    if bytes.fromhex(state_hash(state)) != move.state_hash_after:
        # Never play on with a position that is not the saved one.
        raise ServiceError("INTERNAL", {"reason": "the saved position is different", "step": step})
    return state


async def events_after(db: AsyncSession, game_id: UUID, seq: int, limit: int | None) -> list[tuple[int, Event]]:
    """The events after this number, with their own numbers."""
    query = select(StoredEvent).where(StoredEvent.game_id == game_id, StoredEvent.seq > seq)
    rows = await db.scalars(query.order_by(StoredEvent.seq).limit(limit))
    return [(row.seq, event_of(row)) for row in rows]


async def comments(db: AsyncSession, game_id: UUID) -> list[tuple[int, int, str]]:
    """The seat, the turn and the text of every move that a bot has explained."""
    text = Move.actor_meta["comment"].as_string()
    query = select(Move.seat, Move.turn_no, text).where(Move.game_id == game_id, text.is_not(None)).order_by(Move.step)
    return [(seat, turn, comment) for seat, turn, comment in await db.execute(query)]


async def dice_counts(db: AsyncSession, game_id: UUID) -> dict[int, int]:
    """How often each sum of the two number dice has come up so far."""
    both = StoredEvent.payload["marked"].as_integer() + StoredEvent.payload["plain"].as_integer()
    rolls = select(both, func.count()).where(StoredEvent.game_id == game_id, StoredEvent.type == "DiceRolled")
    return {number: count for number, count in await db.execute(rolls.group_by(both))}


def event_of(row: StoredEvent) -> Event:
    return event_from_plain({"type": row.type, "payload": row.payload})


async def was_done(db: AsyncSession, game_id: UUID, seat: int, message_id: UUID) -> bool:
    same = Move.game_id == game_id, Move.seat == seat, Move.client_msg_id == message_id
    return bool(await db.scalar(select(exists().where(*same))))


def readable(state: GameState) -> Json:
    """The whole position, for people who look for a mistake."""
    return cast(Json, json.loads(to_canonical_json(state)))
