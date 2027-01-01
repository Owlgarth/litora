"""The games that somebody has played to the end."""

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.tables import Game, GameSeat, User
from hexgame.services import lobby

GAMES_IN_HISTORY = 50


@dataclass(frozen=True, slots=True)
class Player:
    user_id: UUID | None  # None: a bot
    name: str
    you: bool
    points: int
    place: int


@dataclass(frozen=True, slots=True)
class Played:
    id: UUID
    finished_at: datetime
    scenario_id: str
    is_test: bool
    winner: bool  # False: the game was ended early
    players: list[Player]  # the best first


async def played(db: AsyncSession, user: User) -> list[Played]:
    """The newest first. A person who has left a game early keeps it: a bot has played on in their name."""
    mine = select(GameSeat.game_id).where(GameSeat.user_id == user.id)
    query = (
        select(Game)
        .where(Game.id.in_(mine), Game.status == "finished", Game.scenario_id != lobby.TUTORIAL)
        .order_by(Game.finished_at.desc(), Game.id.desc())
        .limit(GAMES_IN_HISTORY)
    )
    games = list(await db.scalars(query))
    players: dict[UUID, list[Player]] = {game.id: [] for game in games}
    for seat in await db.scalars(select(GameSeat).where(GameSeat.game_id.in_(players)).order_by(GameSeat.seat)):
        assert seat.display_name is not None and seat.final_vp is not None and seat.final_rank is not None
        players[seat.game_id].append(
            Player(seat.user_id, seat.display_name, seat.user_id == user.id, seat.final_vp, seat.final_rank)
        )
    found = []
    for game in games:
        assert game.finished_at is not None
        ranked = sorted(players[game.id], key=lambda player: player.place)
        found.append(
            Played(game.id, game.finished_at, game.scenario_id, game.is_test, game.winner_seat is not None, ranked)
        )
    return found
