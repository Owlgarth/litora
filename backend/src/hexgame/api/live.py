"""The live connection: the waiting room before the start, and the game after it."""

import asyncio
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, ValidationError
from starlette.websockets import WebSocketDisconnected

from hexgame.api.deps import COOKIE, Services, same_site, services_of
from hexgame.api.games import game_out
from hexgame.api.messages import (
    CLIENT_MESSAGE,
    ClosedMessage,
    CommandMessage,
    CommandResultMessage,
    GameOut,
    LivePlayer,
    LobbyInvite,
    LobbyMessage,
    LobbyTalk,
    PingMessage,
    PresenceMessage,
    ReactionMessage,
    ReactMessage,
    ResyncMessage,
    SayMessage,
    TalkMessage,
    TimerMessage,
    TradeTableMessage,
    UpdateMessage,
    WelcomeMessage,
    error_body,
    parse_command,
)
from hexgame.db.tables import User
from hexgame.engine.view import MapShape, SeenEvent, View
from hexgame.services import invites, lobby, lobby_talk
from hexgame.services.accounts import user_of
from hexgame.services.errors import ServiceError
from hexgame.services.live import Connection, LiveGame, Outcome, PlayerInfo, TimerKind
from hexgame.services.rooms import Guest
from hexgame.services.table import Message, Reaction

REFUSED = 4403  # do not try again. The reason is an error code
CONNECT_AGAIN = 4000
PING_EVERY = 20  # seconds
LONGEST_MESSAGE = 16 * 1024  # bytes
NOT_UNDERSTOOD = '{"type":"command_result","id":null,"ok":false,"error":null}'

router = APIRouter()


@dataclass(frozen=True, slots=True)
class Close:
    code: int
    reason: str = ""


class Page:
    """One open page. Messages wait in a line, so that a slow connection never holds up anybody else."""

    def __init__(self, socket: WebSocket) -> None:
        self._socket = socket
        self._line: asyncio.Queue[str | Close] = asyncio.Queue()

    def send(self, message: BaseModel) -> None:
        self._line.put_nowait(message.model_dump_json())

    def close(self, code: int, reason: str = "") -> None:
        """After everything that was sent before."""
        self._line.put_nowait(Close(code, reason))

    async def write(self) -> None:
        """A page that has just closed is normal: then there is nobody to write to."""
        with suppress(WebSocketDisconnect, WebSocketDisconnected):
            while True:
                item = await self._line.get()
                if isinstance(item, Close):
                    await self._socket.close(item.code, item.reason)
                    return
                await self._socket.send_text(item)

    async def ping(self) -> None:
        while True:
            await asyncio.sleep(PING_EVERY)
            self.send(PingMessage())

    async def read(self) -> str | None:
        """The next message. None when the page is closed, and an empty text if it was not text."""
        message = await self._socket.receive()
        return None if message["type"] == "websocket.disconnect" else message.get("text") or ""

    def not_understood(self) -> None:
        self._line.put_nowait(NOT_UNDERSTOOD)


async def _admit(socket: WebSocket, services: Services, name: str) -> tuple[User, GameOut]:
    if not same_site(socket):
        raise ServiceError("FORBIDDEN")
    token = socket.cookies.get(COOKIE)
    async with services.db.transaction() as db:
        user = await user_of(db, token) if token else None
        if user is None:
            raise ServiceError("NOT_AUTHENTICATED")
        try:
            game_id = UUID(name)
        except ValueError:
            raise ServiceError("NOT_FOUND") from None
        game, seats = await lobby.load_mine(db, user, game_id)
        return user, game_out(game, seats, user, services.online(game_id) | {user.id})


@router.websocket("/ws/games/{game}")
async def live(socket: WebSocket, game: str) -> None:
    # First accept, then check: a connection that is refused before shows the browser no reason.
    await socket.accept()
    page, services = Page(socket), services_of(socket)
    try:
        user, found = await _admit(socket, services, game)
        running = None if found.status == "lobby" else await services.games.get(found.id)
    except ServiceError as problem:
        with suppress(WebSocketDisconnect, WebSocketDisconnected):
            await socket.close(REFUSED, problem.code)
        return
    tasks = [asyncio.create_task(page.write()), asyncio.create_task(page.ping())]
    try:
        if running is None:
            await _waiting_room(page, services, user, found.id)
        else:
            await _play(page, running, user, found)
    finally:
        for task in tasks:
            task.cancel()


# --- The waiting room ---


async def _waiting_room(page: Page, services: Services, user: User, game_id: UUID) -> None:
    one_at_a_time = asyncio.Lock()

    async def changed() -> None:
        # Reading and sending belong together. Otherwise an older picture could arrive after a newer one.
        async with one_at_a_time:
            try:
                async with services.db.transaction() as db:
                    game, seats = await lobby.load_mine(db, user, game_id)
                    talk = await lobby_talk.lines(db, user, game, seats)
                    asked = await invites.sent(db, game_id)
            except ServiceError as problem:  # the lobby is gone, or this person has left
                page.send(ClosedMessage())
                page.close(REFUSED, problem.code)
                return
            page.send(
                LobbyMessage(
                    lobby=game_out(game, seats, user, services.online(game_id)),
                    talk=[LobbyTalk.model_validate(line) for line in talk],
                    invites=[LobbyInvite(user_id=one.user_id, declined=one.declined) for one in asked],
                )
            )
            if game.status != "lobby":
                page.close(CONNECT_AGAIN)

    guest = Guest(user.id, changed)
    services.rooms.add(game_id, guest)
    try:
        await services.rooms.tell(game_id)
        while await page.read() is not None:
            pass  # whatever a page sends in the waiting room is ignored
    finally:
        services.rooms.remove(game_id, guest)
        await services.rooms.tell(game_id)


# --- The game ---


def _players(players: list[PlayerInfo]) -> list[LivePlayer]:
    return [
        LivePlayer.model_validate(
            {
                "seat": player.seat,
                "name": player.name,
                "color_key": player.color,
                "controller": player.controller,
                "online": player.online,
                "can_return": player.can_return,
                "away": player.away,
                "thinking": player.thinking,
            }
        )
        for player in players
    ]


class GamePage:
    """Turns what happens in the game into messages for one page."""

    def __init__(self, page: Page, game: GameOut) -> None:
        self._page, self._game = page, game

    def welcome(self, seat: int, seq: int, view: View, shape: MapShape, players: list[PlayerInfo]) -> None:
        self._page.send(
            WelcomeMessage(seat=seat, seq=seq, view=view, shape=shape, players=_players(players), game=self._game)
        )

    def update(self, from_seq: int, to_seq: int, events: list[SeenEvent], view: View) -> None:
        self._page.send(UpdateMessage(from_seq=from_seq, to_seq=to_seq, events=events, view=view))

    def presence(self, players: list[PlayerInfo]) -> None:
        self._page.send(PresenceMessage(players=_players(players)))

    def timer(self, kind: TimerKind, deadline: datetime | None) -> None:
        left = max(0.0, (deadline - datetime.now(UTC)).total_seconds()) if deadline else None
        self._page.send(TimerMessage(kind=kind, deadline=deadline, seconds_left=left))

    def table(self, entry: Message | Reaction, *, new: bool) -> None:
        if isinstance(entry, Message):
            self._page.send(
                TalkMessage(
                    id=entry.id,
                    seat=entry.seat,
                    to=entry.to,
                    text=entry.text,
                    ready=entry.ready,
                    seq=entry.seq,
                    new=new,
                )
            )
        else:
            self._page.send(
                ReactionMessage(
                    seat=entry.seat, target=entry.target, target_id=entry.target_id, emoji=entry.emoji, new=new
                )
            )


async def _play(page: Page, game: LiveGame, user: User, found: GameOut) -> None:
    connection = await game.connect(user.id, GamePage(page, found))
    try:
        while (text := await page.read()) is not None:
            await _handle(page, game, connection, text)
    finally:
        game.disconnect(connection)


async def _handle(page: Page, game: LiveGame, connection: Connection, text: str) -> None:
    # The database cannot save the letter \u0000, and no real page sends it.
    if len(text.encode(errors="replace")) > LONGEST_MESSAGE or "\\u0000" in text:
        page.not_understood()
        return
    try:
        message = CLIENT_MESSAGE.validate_json(text)
    except ValidationError:
        page.not_understood()
        return
    if isinstance(message, CommandMessage):
        command = parse_command(message.command)
        if command is None:
            outcome = Outcome(False, "INVALID_PARAMS")
        else:
            outcome = await game.command(connection, message.id, command)
        error = None if outcome.ok else error_body(outcome.code, outcome.details)
        page.send(CommandResultMessage(id=message.id, ok=outcome.ok, error=error))  # after the update
    elif isinstance(message, SayMessage | ReactMessage):
        page.send(await _to_table(game, connection, message))
    elif isinstance(message, ResyncMessage):
        await game.resync(connection, message.after_seq)
    elif isinstance(message, TradeTableMessage):
        game.set_table(connection, message.open)


async def _to_table(game: LiveGame, connection: Connection, message: SayMessage | ReactMessage) -> CommandResultMessage:
    try:
        if isinstance(message, SayMessage):
            await game.say(connection, message.to, message.text, message.ready)
        else:
            await game.react(connection, message.target, message.target_id, message.emoji)
    except ServiceError as problem:
        return CommandResultMessage(id=message.id, ok=False, error=error_body(problem.code, problem.details))
    return CommandResultMessage(id=message.id, ok=True)
