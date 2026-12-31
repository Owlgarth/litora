"""What people write to each other in the waiting room.

Only people who sit there can read and write. When the game starts, everything is deleted, in the same transaction:
so nothing of it can reach the game, and with it a bot.
"""

import uuid
from dataclasses import dataclass

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.tables import Game, LobbyMessage, User
from hexgame.services import lobby
from hexgame.services.table import Speed, clean

KEPT = 100  # lines that a page gets. It gets all of them again with every change of the room


@dataclass(frozen=True, slots=True)
class Line:
    id: int
    name: str
    seat: int | None  # where this person sits now. None: they have left
    you: bool
    text: str


async def say(db: AsyncSession, speed: Speed, user: User, game_id: uuid.UUID, text: str) -> None:
    # The game is locked, so that nothing can be written while it starts.
    game, seats = await lobby.load(db, game_id)
    lobby.seat_of(seats, user)
    lobby.only_lobby(game)
    text = clean(text)
    speed.check(user.id)
    db.add(LobbyMessage(game_id=game.id, user_id=user.id, text=text))


async def lines(db: AsyncSession, user: User, game: Game, seats: lobby.Seats) -> list[Line]:
    """The newest ones, in order. Call it only for somebody who sits in the room."""
    lobby.seat_of(seats, user)
    query = (
        select(LobbyMessage.id, LobbyMessage.user_id, User.nickname, LobbyMessage.text)
        .join(User, User.id == LobbyMessage.user_id)
        .where(LobbyMessage.game_id == game.id)
        .order_by(LobbyMessage.id.desc())
        .limit(KEPT)
    )
    sits = {seat.user_id: seat.seat for seat in seats if seat.user_id}
    found = [
        Line(number, name, sits.get(writer), writer == user.id, text)
        for number, writer, name, text in await db.execute(query)
    ]
    return found[::-1]


async def forget(db: AsyncSession, game_id: uuid.UUID) -> None:
    await db.execute(delete(LobbyMessage).where(LobbyMessage.game_id == game_id))
