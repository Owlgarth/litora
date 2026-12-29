"""Look at saved games in the terminal."""

import json
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.database import Database
from hexgame.db.tables import Game, Move, Snapshot, StoredEvent
from hexgame.engine.apply import apply_event
from hexgame.engine.invariants import check_invariants
from hexgame.engine.serialize import state_hash
from hexgame.services import store
from hexgame.services.errors import ServiceError
from hexgame.settings import get_settings


async def check_game(game_id: UUID) -> int:
    """Play all saved events again and compare the position after every move."""
    db = Database(get_settings().database_url)
    try:
        async with db.transaction() as session:
            moves, problems = await _replay(session, await _game(session, game_id))
    finally:
        await db.close()
    for problem in problems:
        print(problem)
    print(f"{moves} moves, {len(problems)} problems")
    return 1 if problems else 0


async def _game(db: AsyncSession, game_id: UUID) -> Game:
    game = await db.get(Game, game_id)
    if game is None:
        raise SystemExit(f"there is no game {game_id}")
    return game


async def _replay(db: AsyncSession, game: Game) -> tuple[int, list[str]]:
    moves = list(await db.scalars(select(Move).where(Move.game_id == game.id).order_by(Move.step)))
    snapshots = {
        snapshot.step: snapshot
        for snapshot in await db.scalars(select(Snapshot).where(Snapshot.game_id == game.id).order_by(Snapshot.step))
    }
    events: dict[int, list[StoredEvent]] = {}
    for event in await db.scalars(select(StoredEvent).where(StoredEvent.game_id == game.id).order_by(StoredEvent.seq)):
        events.setdefault(event.step, []).append(event)
    if 0 not in snapshots:
        return len(moves), ["the first position is not saved"]
    state, problems = store.unpack(snapshots[0], store.map_of(game)), []
    for number, move in enumerate(moves):
        if move.step != number:
            problems.append(f"move {number} is missing")
            break
        if number:
            for row in events.get(number, []):
                apply_event(state, store.event_of(row))
        digest = bytes.fromhex(state_hash(state))
        if digest != move.state_hash_after:
            problems.append(f"move {number}: the position is not the saved one")
            break
        if state.seq != move.seq_to:
            problems.append(f"move {number}: ends with event {state.seq} instead of {move.seq_to}")
        if number in snapshots and snapshots[number].state_hash != digest:
            problems.append(f"move {number}: the snapshot is different")
        problems += [f"move {number}: {broken}" for broken in check_invariants(state)]
    if moves and (game.head_step, game.head_seq) != (moves[-1].step, moves[-1].seq_to):
        problems.append("the row of the game does not point to the last move")
    return len(moves), problems


async def show_game(game_id: UUID, step: int | None) -> int:
    """One line for each move, or the whole position after one of them."""
    db = Database(get_settings().database_url)
    try:
        async with db.transaction() as session:
            game = await _game(session, game_id)
            if step is not None:
                print(json.dumps(store.readable(await store.load_state(session, game, step)), indent=2))
                return 0
            for move in await session.scalars(select(Move).where(Move.game_id == game_id).order_by(Move.step)):
                command = {name: value for name, value in move.command.items() if name != "kind"}
                print(
                    f"{move.step:5}  turn {move.turn_no:3}  seat {'-' if move.seat is None else move.seat}  "
                    f"{move.actor_kind:7}  {move.vp_after}  {move.command_kind} {json.dumps(command)}"
                )
    except ServiceError as problem:
        raise SystemExit(f"{problem.code} {problem.details}") from None
    finally:
        await db.close()
    return 0
