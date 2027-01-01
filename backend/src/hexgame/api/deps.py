"""What the paths of the API need: the database, the person who asks, and what lives as long as the server."""

from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Annotated, cast
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import Depends
from fastapi.requests import HTTPConnection
from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.database import Database
from hexgame.db.tables import User
from hexgame.services.accounts import (
    NAME_REQUESTS_LIMIT,
    NAME_REQUESTS_OF_ALL,
    TAKEN_LOGINS_LIMIT,
    WRONG_CODES_LIMIT,
    WRONG_PASSWORDS_LIMIT,
    WRONG_PASSWORDS_OF_ALL,
    Tries,
    user_of,
)
from hexgame.services.ai import AiBots
from hexgame.services.errors import ServiceError
from hexgame.services.live import LiveGames
from hexgame.services.rooms import Rooms
from hexgame.services.table import Speed

COOKIE = "litora_session"


@dataclass(frozen=True, slots=True)
class Services:
    """Lives as long as the server."""

    db: Database
    games: LiveGames
    ai: AiBots
    wrong_codes: Tries = field(default_factory=lambda: Tries(WRONG_CODES_LIMIT, WRONG_CODES_LIMIT))
    wrong_passwords: Tries = field(default_factory=lambda: Tries(WRONG_PASSWORDS_LIMIT, WRONG_PASSWORDS_OF_ALL))
    taken_logins: Tries = field(default_factory=lambda: Tries(TAKEN_LOGINS_LIMIT, TAKEN_LOGINS_LIMIT))
    name_requests: Tries = field(default_factory=lambda: Tries(NAME_REQUESTS_LIMIT, NAME_REQUESTS_OF_ALL))
    rooms: Rooms = field(default_factory=Rooms)
    talk_speed: Speed = field(default_factory=Speed)  # in the waiting rooms

    def online(self, game_id: UUID) -> set[UUID]:
        """Everybody who has the waiting room or the game open."""
        return self.rooms.online(game_id) | self.games.online(game_id)


def services_of(connection: HTTPConnection) -> Services:
    return cast(Services, connection.app.state.services)


async def transaction(connection: HTTPConnection) -> AsyncIterator[AsyncSession]:
    async with services_of(connection).db.transaction() as db:
        yield db


# One request is one transaction. scope="function" saves it before the answer goes out: otherwise the browser
# could ask again and still get the old values.
Db = Annotated[AsyncSession, Depends(transaction, scope="function")]
Shared = Annotated[Services, Depends(services_of)]


async def current_user(connection: HTTPConnection, db: Db) -> User:
    token = connection.cookies.get(COOKIE)
    user = await user_of(db, token) if token else None
    if user is None:
        raise ServiceError("NOT_AUTHENTICATED")
    return user


Me = Annotated[User, Depends(current_user)]


def same_site(connection: HTTPConnection) -> bool:
    """False if the page that asks comes from another address. Other pages must not act for our players."""
    origin = connection.headers.get("origin")
    return origin is None or urlsplit(origin).netloc == connection.headers.get("host")
