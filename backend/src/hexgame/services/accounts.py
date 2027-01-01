"""Who somebody is: a profile with an email and a password. A code brings the same person to a second device."""

import asyncio
import base64
import hmac
import re
import secrets
import unicodedata
import uuid
from collections import deque
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from hashlib import scrypt, sha256

from sqlalchemy import ColumnElement, and_, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.tables import AuthSession, User
from hexgame.services.errors import ServiceError

CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # without I, O, 0 and 1, which look alike
SESSION_LENGTH = timedelta(days=365)
SEEN_EVERY = timedelta(hours=1)
DEVICE_CODE_LENGTH = timedelta(minutes=2)  # read off the screen and typed into the other device right away
SERVER_CODE_LENGTH = timedelta(minutes=10)  # printed on the server, it first has to be sent to the person
TRIES_PERIOD = timedelta(minutes=10)
WRONG_CODES_LIMIT = 10
WRONG_PASSWORDS_LIMIT, WRONG_PASSWORDS_OF_ALL = 10, 300  # for one email, and on the whole server
TAKEN_EMAILS_LIMIT = 20  # so that nobody can ask for many addresses whether they have a profile
NAME_REQUESTS_LIMIT, NAME_REQUESTS_OF_ALL = 20, 600  # so that nobody asks every name to be a friend
AN_EMAIL = re.compile(r"[^@]+@[^@]+\.[^@]+")  # no message is ever sent to it
LONGEST_EMAIL = 254
SCRYPT = (2**14, 8, 5)  # n, r, p: 16 MB for each guess


def new_code(length: int) -> str:
    return "".join(secrets.choice(CODE_LETTERS) for _ in range(length))


def _hash(secret: str) -> bytes:
    return sha256(secret.encode()).digest()


# --- Passwords ---


def _derive(password: str, salt: bytes, n: int, r: int, p: int) -> bytes:
    # The same letters can be written in two ways, and not every keyboard takes the same one.
    return scrypt(unicodedata.normalize("NFC", password).encode(errors="replace"), salt=salt, n=n, r=r, p=p, dklen=32)


def _hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    key = _derive(password, salt, *SCRYPT)
    parts = [*map(str, SCRYPT), base64.b64encode(salt).decode(), base64.b64encode(key).decode()]
    return "$".join(["scrypt", *parts])


def _matches(password: str, stored: str) -> bool:
    _, n, r, p, salt, key = stored.split("$")
    return hmac.compare_digest(_derive(password, base64.b64decode(salt), int(n), int(r), int(p)), base64.b64decode(key))


# An unknown email has to take as long as a wrong password, so there is something to compare with.
_NOBODY = _hash_password(secrets.token_urlsafe(32))


async def hash_password(password: str) -> str:
    """Slow on purpose, so the server does something else in the meantime."""
    return await asyncio.to_thread(_hash_password, password)


async def matches(password: str, stored: str | None) -> bool:
    right = await asyncio.to_thread(_matches, password, stored or _NOBODY)
    return right and stored is not None


# --- Emails and nicknames ---


def tidy_nickname(nickname: str) -> str:
    """One way to write a name, because friends find each other by typing it."""
    return " ".join(unicodedata.normalize("NFC", nickname).split())


def named(nickname: str) -> ColumnElement[bool]:
    """The one person with this name. Capital letters make no difference."""
    return and_(func.lower(User.nickname) == func.lower(tidy_nickname(nickname)), User.deleted_at.is_(None))


def email_key(email: str) -> str:
    """How an email is saved and compared: capital letters make no difference."""
    return unicodedata.normalize("NFC", email.strip()).casefold()


def _new_email(email: str) -> str:
    key = email_key(email)
    # "C" are control letters and letters that cannot be seen, "Z" are all kinds of spaces.
    unseen = any(unicodedata.category(letter)[0] in "CZ" for letter in key)
    if unseen or len(key) > LONGEST_EMAIL or not AN_EMAIL.fullmatch(key):
        raise ServiceError("INVALID_EMAIL")
    return key


async def _save_email(db: AsyncSession, user: User, email: str, password: str) -> None:
    key = _new_email(email)
    if await db.scalar(select(User.id).where(User.email == key)):
        raise ServiceError("EMAIL_TAKEN")
    user.email, user.password_hash = key, await hash_password(password)
    db.add(user)
    try:
        await db.flush()
    except IntegrityError as problem:  # somebody else took one of the two in this very moment
        raise ServiceError("NICKNAME_TAKEN" if "users_nickname_idx" in str(problem.orig) else "EMAIL_TAKEN") from None


# --- Profiles ---


async def register(
    db: AsyncSession, nickname: str, email: str, password: str, user_agent: str | None
) -> tuple[User, str]:
    """A new profile. The second value is the token for the cookie. Names and emails are each used once."""
    name = tidy_nickname(nickname)
    if any(unicodedata.category(letter)[0] == "C" for letter in name):  # letters that cannot be seen
        raise ServiceError("INVALID_PARAMS", {"field": "nickname"})
    if "@" in name:  # others see the name. Nobody should show an email by mistake
        raise ServiceError("INVALID_USERNAME")
    if await db.scalar(select(User.id).where(named(name))):
        raise ServiceError("NICKNAME_TAKEN")
    user = User(id=uuid.uuid7(), nickname=name)
    await _save_email(db, user, email, password)
    return user, await start_session(db, user, user_agent)


async def sign_in(db: AsyncSession, email: str, password: str, user_agent: str | None) -> tuple[User, str]:
    """One answer for an unknown email and for a wrong password."""
    user = await db.scalar(select(User).where(User.email == email_key(email), User.deleted_at.is_(None)))
    if not await matches(password, user.password_hash if user else None) or user is None:
        raise ServiceError("WRONG_LOGIN")
    return user, await start_session(db, user, user_agent)


async def add_email(db: AsyncSession, user: User, email: str, password: str) -> None:
    """For somebody who signed in with only a nickname, before there were passwords."""
    await db.refresh(user, with_for_update=True)
    if user.email is not None:
        raise ServiceError("FORBIDDEN")
    await _save_email(db, user, email, password)


async def change_password(db: AsyncSession, user: User, token: str, current: str | None, new: str) -> None:
    """Without the old password only right after a device code: that is how a forgotten one is replaced.
    All other devices are signed out."""
    session = await _session(db, token)
    assert session is not None  # the request is signed in with it
    if user.password_hash is None:
        raise ServiceError("FORBIDDEN")
    if not session.by_code and not await matches(current or "", user.password_hash):
        raise ServiceError("WRONG_PASSWORD")
    user.password_hash = await hash_password(new)
    delete_device_code(user)
    session.by_code = False
    others = update(AuthSession).where(AuthSession.user_id == user.id, AuthSession.id != session.id)
    await db.execute(others.where(AuthSession.revoked_at.is_(None)).values(revoked_at=datetime.now(UTC)))


async def password_needed(db: AsyncSession, token: str) -> bool:
    """Whether a new password needs the old one."""
    session = await _session(db, token)
    return session is None or not session.by_code


# --- Signed-in browsers ---


async def start_session(db: AsyncSession, user: User, user_agent: str | None, *, by_code: bool = False) -> str:
    """The token goes only to the browser. The database gets its hash."""
    token = secrets.token_urlsafe(32)
    db.add(
        AuthSession(
            id=uuid.uuid7(),
            user_id=user.id,
            token_hash=_hash(token),
            user_agent=user_agent[:300] if user_agent else None,
            expires_at=datetime.now(UTC) + SESSION_LENGTH,
            by_code=by_code,
        )
    )
    await db.flush()
    return token


async def _session(db: AsyncSession, token: str) -> AuthSession | None:
    query = select(AuthSession).where(AuthSession.token_hash == _hash(token), AuthSession.revoked_at.is_(None))
    return await db.scalar(query)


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
    if session := await _session(db, token):
        session.revoked_at = datetime.now(UTC)


# --- Codes for another device ---


def create_device_code(user: User, length: timedelta = DEVICE_CODE_LENGTH) -> tuple[str, datetime]:
    """There is a code only when somebody asks for one. A new one replaces the old one."""
    code, expires_at = new_code(8), datetime.now(UTC) + length
    user.device_code_hash = _hash(code)
    user.device_code_expires_at = expires_at
    return code, expires_at


def delete_device_code(user: User) -> None:
    user.device_code_hash = user.device_code_expires_at = None


def device_code_end(user: User) -> datetime | None:
    """When the code that can still be used ends. None if there is none."""
    end = user.device_code_expires_at
    return end if end and end > datetime.now(UTC) else None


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
    delete_device_code(user)
    return user, await start_session(db, user, user_agent, by_code=True)


# --- Against trying out ---


class Tries:
    """Counts wrong answers, for each name and on the whole server, so that nobody can try them all.

    Only in memory: a wrong answer undoes the transaction, and a number in the database would be undone too.
    """

    def __init__(self, each: int, everybody: int) -> None:
        self._each, self._everybody = each, everybody
        self._times: deque[tuple[datetime, str]] = deque()

    @contextmanager
    def counting(self, wrong: str, name: str = "") -> Iterator[None]:
        """The try counts if it ends with the error `wrong`. It is counted before it is checked: otherwise many at the
        same moment would get through."""
        self.take(name)
        counts = False
        try:
            yield
        except ServiceError as problem:
            counts = problem.code == wrong
            raise
        finally:
            if not counts:
                self._give_back(name)

    def take(self, name: str = "") -> None:
        """One more try. RATE_LIMITED if there were too many."""
        now = datetime.now(UTC)
        while self._times and now - self._times[0][0] > TRIES_PERIOD:
            self._times.popleft()
        if len(self._times) >= self._everybody or sum(other == name for _, other in self._times) >= self._each:
            raise ServiceError("RATE_LIMITED")
        self._times.append((now, name))

    def _give_back(self, name: str) -> None:
        for index in range(len(self._times) - 1, -1, -1):
            if self._times[index][1] == name:
                del self._times[index]
                return
