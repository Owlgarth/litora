"""Friends. There is no search and no list of people: somebody from a waiting room or a game of mine can be asked,
and somebody whose whole name I know."""

from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import ColumnElement, and_, delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.database import insert_into
from hexgame.db.tables import Friendship, GameSeat, Invite, SecondsSince, User
from hexgame.services import notices
from hexgame.services.accounts import named
from hexgame.services.errors import ServiceError


@dataclass(frozen=True, slots=True)
class Other:
    """Another person, as far as somebody else may know them: never the email."""

    user_id: UUID
    nickname: str


@dataclass(frozen=True, slots=True)
class Request(Other):
    seconds_ago: float


@dataclass(frozen=True, slots=True)
class Circle:
    friends: list[Other]
    requests: list[Request]  # they have asked me
    sent: list[UUID]  # I have asked them


def _between(one: UUID, other: UUID) -> ColumnElement[bool]:
    return or_(
        and_(Friendship.requester_id == one, Friendship.addressee_id == other),
        and_(Friendship.requester_id == other, Friendship.addressee_id == one),
    )


async def _row(db: AsyncSession, one: UUID, other: UUID) -> Friendship | None:
    return await db.scalar(select(Friendship).where(_between(one, other)).with_for_update())


async def are_friends(db: AsyncSession, one: UUID, other: UUID) -> bool:
    row = await db.scalar(select(Friendship).where(_between(one, other)))
    return row is not None and row.accepted_at is not None


async def circle(db: AsyncSession, user: User) -> Circle:
    """By name."""
    query = (
        select(Friendship, User.id, User.nickname, SecondsSince(Friendship.created_at))
        .join(
            User,
            or_(
                and_(Friendship.requester_id == user.id, User.id == Friendship.addressee_id),
                and_(Friendship.addressee_id == user.id, User.id == Friendship.requester_id),
            ),
        )
        .where(User.deleted_at.is_(None))
        .order_by(func.lower(User.nickname), User.id)
    )
    found = Circle([], [], [])
    for row, other_id, nickname, ago in await db.execute(query):
        if row.accepted_at is not None:
            found.friends.append(Other(other_id, nickname))
        elif row.addressee_id == user.id:
            found.requests.append(Request(other_id, nickname, float(ago)))
        else:
            found.sent.append(other_id)
    return found


async def ask(db: AsyncSession, user: User, other_id: UUID) -> None:
    """Asks somebody who was in a room or a game with me."""
    mine = select(GameSeat.game_id).where(GameSeat.user_id == user.id)
    together = select(GameSeat.game_id).where(GameSeat.user_id == other_id, GameSeat.game_id.in_(mine)).limit(1)
    if other_id == user.id or await db.scalar(together) is None:
        raise ServiceError("NOT_FOUND")
    await _request(db, user, other_id)


async def ask_by_name(db: AsyncSession, user: User, nickname: str) -> tuple[Other, bool]:
    """Who was asked, and whether the two are friends now."""
    found = await db.scalar(select(User).where(named(nickname)))
    if found is None:
        raise ServiceError("UNKNOWN_NICKNAME")
    if found.id == user.id:
        raise ServiceError("OWN_NICKNAME")
    return Other(found.id, found.nickname), await _request(db, user, found.id)


async def _request(db: AsyncSession, user: User, other_id: UUID) -> bool:
    """Asking somebody who has asked me is a yes. True if the two are friends now."""
    row = await _row(db, user.id, other_id)
    if row is None:
        # Both can ask in the same moment. Then the second request is simply not saved.
        query = insert_into(db, Friendship).values(requester_id=user.id, addressee_id=other_id)
        await db.execute(query.on_conflict_do_nothing())
        return False
    if row.addressee_id == user.id and row.accepted_at is None:
        _befriend(db, row)
    return row.accepted_at is not None


def _befriend(db: AsyncSession, row: Friendship) -> None:
    """The one who asked is told."""
    row.accepted_at = datetime.now(UTC)
    notices.add(db, row.requester_id, "friend_accepted", row.addressee_id)


async def accept(db: AsyncSession, user: User, other_id: UUID) -> None:
    row = await _row(db, user.id, other_id)
    if row is None or (row.accepted_at is None and row.addressee_id != user.id):
        raise ServiceError("NOT_FOUND")
    if row.accepted_at is None:
        _befriend(db, row)


async def remove(db: AsyncSession, user: User, other_id: UUID) -> None:
    """Says no to a request, takes mine back, or ends a friendship. Open invitations between the two end with it."""
    await db.execute(delete(Friendship).where(_between(user.id, other_id)))
    await notices.forget_between(db, user.id, other_id)
    await db.execute(
        delete(Invite).where(
            or_(
                and_(Invite.from_user_id == user.id, Invite.to_user_id == other_id),
                and_(Invite.from_user_id == other_id, Invite.to_user_id == user.id),
            )
        )
    )
