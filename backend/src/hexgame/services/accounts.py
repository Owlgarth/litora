"""Who somebody is. A nickname is enough, and a code brings the same person to a second device."""

import secrets
import unicodedata
import uuid
from collections import deque
from datetime import UTC, datetime, timedelta
from hashlib import sha256

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.tables import AuthSession, User
from hexgame.services.errors import ServiceError

CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # without I, O, 0 and 1, which look alike
SESSION_LENGTH = timedelta(days=365)
SEEN_EVERY = timedelta(hours=1)
DEVICE_CODE_LENGTH = timedelta(minutes=10)
WRONG_CODES_PERIOD = timedelta(minutes=10)
WRONG_CODES_LIMIT = 10


def new_code(length: int) -> str:
    return "".join(secrets.choice(CODE_LETTERS) for _ in range(length))


def _hash(secret: str) -> bytes:
    return sha256(secret.encode()).digest()


async def sign_in(db: AsyncSession, nickname: str, user_agent: str | None) -> tuple[User, str]:
    """Always a new user: names do not have to be unique. The second value is the token for the cookie."""
    if any(unicodedata.category(letter) == "Cc" for letter in nickname):
        raise ServiceError("INVALID_PARAMS", {"field": "nickname"})
    user = User(id=uuid.uuid7(), nickname=nickname)
    db.add(user)
    await db.flush()
    return user, await start_session(db, user, user_agent)


async def start_session(db: AsyncSession, user: User, user_agent: str | None) -> str:
    """The token goes only to the browser. The database gets its hash."""
    token = secrets.token_urlsafe(32)
    db.add(
        AuthSession(
            id=uuid.uuid7(),
            user_id=user.id,
            token_hash=_hash(token),
            user_agent=user_agent[:300] if user_agent else None,
            expires_at=datetime.now(UTC) + SESSION_LENGTH,
        )
    )
    await db.flush()
    return token


async def user_of(db: AsyncSession, token: str) -> User | None:
    now = datetime.now(UTC)
    query = (
        select(AuthSession, User)
        .join(User, User.id == AuthSession.user_id)
        .where(
            AuthSession.token_hash == _hash(token),
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > now,
            User.deleted_at.is_(None),
        )
    )
    row = (await db.execute(query)).one_or_none()
    if row is None:
        return None
    session, user = row
    if now - session.last_seen_at > SEEN_EVERY:
        session.last_seen_at = user.last_seen_at = now
        session.expires_at = now + SESSION_LENGTH
    return user


async def sign_out(db: AsyncSession, token: str) -> None:
    query = select(AuthSession).where(AuthSession.token_hash == _hash(token), AuthSession.revoked_at.is_(None))
    if session := await db.scalar(query):
        session.revoked_at = datetime.now(UTC)


def create_device_code(user: User) -> tuple[str, datetime]:
    """A new code replaces the old one."""
    code, expires_at = new_code(8), datetime.now(UTC) + DEVICE_CODE_LENGTH
    user.device_code_hash = _hash(code)
    user.device_code_expires_at = expires_at
    return code, expires_at


async def use_device_code(db: AsyncSession, code: str, user_agent: str | None) -> tuple[User, str]:
    """Sign in on another device as the person who made the code. It works only once."""
    typed = code.upper().replace(" ", "").replace("-", "")
    # The lock makes sure that two devices cannot use the same code at the same moment.
    query = select(User).where(
        User.device_code_hash == _hash(typed),
        User.device_code_expires_at > datetime.now(UTC),
        User.deleted_at.is_(None),
    )
    user = await db.scalar(query.with_for_update())
    if user is None:
        raise ServiceError("INVALID_CODE")
    user.device_code_hash = user.device_code_expires_at = None
    return user, await start_session(db, user, user_agent)


class WrongCodes:
    """Counts wrong codes on the whole server, so that nobody can try them all.

    Only in memory: a wrong code undoes the transaction, and a number in the database would be undone too.
    """

    def __init__(self) -> None:
        self._times: deque[datetime] = deque()

    def check(self) -> None:
        now = datetime.now(UTC)
        while self._times and now - self._times[0] > WRONG_CODES_PERIOD:
            self._times.popleft()
        if len(self._times) >= WRONG_CODES_LIMIT:
            raise ServiceError("RATE_LIMITED")

    def add(self) -> None:
        self._times.append(datetime.now(UTC))
