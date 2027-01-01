"""What somebody is told and then puts away.

Invitations and friend requests are not saved here: they have their own tables and stay until they are answered.
"""

import uuid
from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.tables import Notification, User

type Kind = Literal["friend_accepted"]


@dataclass(frozen=True, slots=True)
class Notice:
    id: UUID
    kind: str  # a Kind, as it was saved
    nickname: str  # who it is about
    seconds_ago: float


def add(db: AsyncSession, user_id: UUID, kind: Kind, from_user_id: UUID) -> None:
    db.add(Notification(id=uuid.uuid7(), user_id=user_id, kind=kind, from_user_id=from_user_id))


async def waiting(db: AsyncSession, user: User) -> list[Notice]:
    """The newest first, at most 20."""
    query = (
        select(
            Notification.id,
            Notification.kind,
            User.nickname,
            func.extract("epoch", func.now() - Notification.created_at),
        )
        .join(User, User.id == Notification.from_user_id)
        .where(Notification.user_id == user.id, User.deleted_at.is_(None))
        .order_by(Notification.created_at.desc())
        .limit(20)
    )
    return [Notice(id, kind, name, float(ago)) for id, kind, name, ago in await db.execute(query)]


async def dismiss(db: AsyncSession, user: User, notice_id: UUID) -> None:
    await db.execute(delete(Notification).where(Notification.id == notice_id, Notification.user_id == user.id))


async def forget_between(db: AsyncSession, one: UUID, other: UUID) -> None:
    either = or_(
        and_(Notification.user_id == one, Notification.from_user_id == other),
        and_(Notification.user_id == other, Notification.from_user_id == one),
    )
    await db.execute(delete(Notification).where(either))
