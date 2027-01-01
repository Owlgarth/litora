"""A friend is asked into a waiting room, and sees that on their own page.

An invitation lasts as long as the waiting room has a free seat: the start, the last seat and the end of the room delete
it, see lobby.forget_invites.
"""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import exists, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.tables import Game, GameSeat, Invite, User
from hexgame.services import friends, lobby
from hexgame.services.errors import ServiceError


@dataclass(frozen=True, slots=True)
class Incoming:
    game_id: UUID
    from_name: str
    scenario_id: str
    vp_target: int
    open_seats: int
    seconds_ago: float


@dataclass(frozen=True, slots=True)
class Sent:
    """What the people in the room see."""

    user_id: UUID
    declined: bool


async def invite(db: AsyncSession, user: User, game_id: UUID, friend_id: UUID) -> None:
    """Everybody in the room can ask their own friends. Asking again after a no is allowed."""
    game, seats = await lobby.load(db, game_id)
    lobby.seat_of(seats, user)
    lobby.only_lobby(game)
    if not await friends.are_friends(db, user.id, friend_id):
        raise ServiceError("NOT_FOUND")
    if any(seat.user_id == friend_id for seat in seats):
        return
    if all(seat.controller != "open" for seat in seats):
        raise ServiceError("GAME_FULL")
    query = insert(Invite).values(game_id=game.id, to_user_id=friend_id, from_user_id=user.id)
    await db.execute(
        query.on_conflict_do_update(
            index_elements=[Invite.game_id, Invite.to_user_id],
            set_={"from_user_id": user.id, "created_at": func.now(), "declined_at": None},
        )
    )


async def accept(db: AsyncSession, user: User, game_id: UUID) -> tuple[Game, lobby.Seats]:
    """The same as joining with the code."""
    query = select(Invite.game_id).where(
        Invite.game_id == game_id, Invite.to_user_id == user.id, Invite.declined_at.is_(None)
    )
    if await db.scalar(query) is None:
        raise ServiceError("INVITE_GONE")
    return await lobby.join_game(db, user, game_id, None)


async def decline(db: AsyncSession, user: User, game_id: UUID) -> None:
    query = update(Invite).where(Invite.game_id == game_id, Invite.to_user_id == user.id)
    await db.execute(query.values(declined_at=func.now()))


async def incoming(db: AsyncSession, user: User) -> list[Incoming]:
    """The newest first."""
    open_seats = (
        select(func.count())
        .where(GameSeat.game_id == Game.id, GameSeat.controller == "open")
        .correlate(Game)
        .scalar_subquery()
    )
    query = (
        select(
            Game.id,
            User.nickname,
            Game.scenario_id,
            Game.rules_config,
            open_seats,
            func.extract("epoch", func.now() - Invite.created_at),
        )
        .join(Invite, Invite.game_id == Game.id)
        .join(User, User.id == Invite.from_user_id)
        .where(
            Invite.to_user_id == user.id,
            Invite.declined_at.is_(None),
            Game.status == "lobby",
            exists().where(GameSeat.game_id == Game.id, GameSeat.controller == "open").correlate(Game),
        )
        .order_by(Invite.created_at.desc())
    )
    return [
        Incoming(game_id, name, scenario_id, rules["vp_target"], count, float(ago))
        for game_id, name, scenario_id, rules, count, ago in await db.execute(query)
    ]


async def sent(db: AsyncSession, game_id: UUID) -> list[Sent]:
    query = select(Invite.to_user_id, Invite.declined_at).where(Invite.game_id == game_id).order_by(Invite.created_at)
    return [Sent(user_id, declined is not None) for user_id, declined in await db.execute(query)]
