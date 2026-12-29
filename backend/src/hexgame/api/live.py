"""The live connection. In the waiting room, the server sends every change at once."""

import asyncio
from contextlib import suppress
from uuid import UUID

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from starlette.websockets import WebSocketDisconnected

from hexgame.api.deps import COOKIE, Services, same_site, services_of
from hexgame.api.games import game_out
from hexgame.api.messages import ClosedMessage, LobbyMessage, PingMessage
from hexgame.db.tables import User
from hexgame.services import lobby
from hexgame.services.accounts import user_of
from hexgame.services.errors import ServiceError
from hexgame.services.rooms import Guest

REFUSED = 4403  # do not try again. The reason is an error code
CONNECT_AGAIN = 4000
PING_EVERY = 20  # seconds

router = APIRouter()


class Page:
    """One open page. A page that has just closed is normal: sending to it does nothing."""

    def __init__(self, socket: WebSocket) -> None:
        self._socket = socket

    async def send(self, message: BaseModel) -> None:
        with suppress(WebSocketDisconnect, WebSocketDisconnected):
            await self._socket.send_text(message.model_dump_json())

    async def close(self, code: int, reason: str = "") -> None:
        with suppress(WebSocketDisconnect, WebSocketDisconnected):
            await self._socket.close(code, reason)

    async def ping(self) -> None:
        while True:
            await asyncio.sleep(PING_EVERY)
            await self.send(PingMessage())

    async def wait_until_closed(self) -> None:
        """Whatever a page sends in the waiting room is ignored."""
        while (await self._socket.receive())["type"] != "websocket.disconnect":
            pass


async def _admit(socket: WebSocket, services: Services, game: str) -> tuple[User, UUID]:
    if not same_site(socket):
        raise ServiceError("FORBIDDEN")
    token = socket.cookies.get(COOKIE)
    async with services.db.transaction() as db:
        user = await user_of(db, token) if token else None
        if user is None:
            raise ServiceError("NOT_AUTHENTICATED")
        try:
            game_id = UUID(game)
        except ValueError:
            raise ServiceError("NOT_FOUND") from None
        await lobby.load_mine(db, user, game_id)
    return user, game_id


@router.websocket("/ws/games/{game}")
async def live(socket: WebSocket, game: str) -> None:
    # First accept, then check: a connection that is refused before shows the browser no reason.
    await socket.accept()
    page, services = Page(socket), services_of(socket)
    try:
        user, game_id = await _admit(socket, services, game)
    except ServiceError as problem:
        await page.close(REFUSED, problem.code)
        return
    ping = asyncio.create_task(page.ping())
    try:
        await _waiting_room(page, services, user, game_id)
    finally:
        ping.cancel()


async def _waiting_room(page: Page, services: Services, user: User, game_id: UUID) -> None:
    one_at_a_time = asyncio.Lock()

    async def changed() -> None:
        # Reading and sending belong together. Otherwise an older picture could arrive after a newer one.
        async with one_at_a_time:
            try:
                async with services.db.transaction() as db:
                    game, seats = await lobby.load_mine(db, user, game_id)
            except ServiceError as problem:  # the lobby is gone, or this person has left
                await page.send(ClosedMessage())
                await page.close(REFUSED, problem.code)
                return
            await page.send(LobbyMessage(lobby=game_out(game, seats, user, services.rooms.online(game_id))))
            if game.status != "lobby":
                await page.close(CONNECT_AGAIN)

    guest = Guest(user.id, changed)
    services.rooms.add(game_id, guest)
    try:
        await services.rooms.tell(game_id)
        await page.wait_until_closed()
    finally:
        services.rooms.remove(game_id, guest)
        await services.rooms.tell(game_id)
