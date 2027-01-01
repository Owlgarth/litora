"""From the waiting room to a running game."""

import secrets
from datetime import UTC, datetime
from typing import cast
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.tables import Game, User
from hexgame.engine.new_game import empty_state, new_game
from hexgame.engine.scenario import scenario_from
from hexgame.engine.state import RulesConfig, SeatInfo
from hexgame.engine.words import Controller
from hexgame.services import lobby, lobby_talk, store
from hexgame.services.ai import LEVEL as AI_LEVEL
from hexgame.services.ai import AiBots
from hexgame.services.errors import ServiceError


async def start(db: AsyncSession, ai: AiBots, user: User, game_id: UUID) -> tuple[Game, lobby.Seats]:
    """The host starts the game. The first position is saved as step 0."""
    game, seats = await lobby.load_as_host(db, user, game_id)
    if not lobby.can_start(game, seats):
        raise ServiceError("SEATS_OPEN")
    if any(seat.bot_difficulty == AI_LEVEL for seat in seats):
        ai.need()
    config = RulesConfig(**game.rules_config)
    scenario = scenario_from(game.scenario_def)
    infos = [SeatInfo(cast(Controller, seat.controller), seat.bot_difficulty) for seat in seats]
    seed = secrets.token_bytes(32)
    state, events = new_game(config, scenario, infos, seed)
    move = store.NewMove(
        step=0,
        before=empty_state(scenario, infos, config),
        after=state,
        events=events,
        command={"kind": "new_game"},
        actor=store.Actor("system"),
        game_fields={
            "status": "in_progress",
            "started_at": datetime.now(UTC),
            "rng_seed": seed,
            "bot_seed": secrets.randbits(62),
        },
    )
    await store.append(db, game.id, move)
    await lobby_talk.forget(db, game.id)
    await lobby.forget_invites(db, game.id)
    await db.refresh(game)
    return game, seats
