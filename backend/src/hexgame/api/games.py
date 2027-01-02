"""Maps, waiting rooms and seats, and what people can do with a running game apart from playing."""

from functools import lru_cache
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Path

from hexgame.api.deps import Db, Me, Services, Shared
from hexgame.api.messages import (
    BotChange,
    CommentOut,
    DiceOut,
    GameChange,
    GameOut,
    GiveToBot,
    JoinGame,
    LobbyTalkIn,
    MySeatChange,
    NewInvite,
    ReportIn,
    ScenarioOut,
    SeatChange,
    SeatColorChange,
)
from hexgame.db.tables import Game, GameSeat, User
from hexgame.engine.projection import map_shape
from hexgame.engine.scenario import hex_id
from hexgame.engine.words import Json
from hexgame.services import invites, lobby, lobby_talk, start, store
from hexgame.services.ai import LEVEL as AI_LEVEL
from hexgame.services.errors import ServiceError
from hexgame.services.live import LiveGame

router = APIRouter(tags=["games"])

SeatNumber = Annotated[int, Path(ge=0, le=5)]


def game_out(game: Game, seats: list[GameSeat], user: User, online: set[UUID]) -> GameOut:
    """The game as this person sees it."""
    return GameOut.model_validate(
        {
            "id": game.id,
            "status": game.status,
            "invite_code": game.invite_code,
            "you_are_host": game.host_user_id == user.id,
            "is_test": game.is_test,
            "is_tutorial": game.scenario_id == lobby.TUTORIAL,
            "player_count": game.player_count,
            "scenario_id": game.scenario_id,
            "vp_target": game.rules_config["vp_target"],
            "timers": game.timers,
            "bots": lobby.bot_options(game),
            "seats": [
                {
                    "seat": seat.seat,
                    "controller": seat.controller,
                    "name": seat.display_name,
                    "color_key": seat.color_key,
                    "difficulty": seat.bot_difficulty,
                    "effort": seat.bot_effort,
                    "online": seat.controller == "bot" or seat.user_id in online,
                    "you": seat.user_id == user.id,
                    "user_id": seat.user_id,
                }
                for seat in seats
            ],
            "can_start": lobby.can_start(game, seats),
            "updated_at": game.updated_at,
            "winner_seat": game.winner_seat,
        }
    )


def _harbors(data: Json, players: int) -> list[str]:
    """SEA-02: with 3 players, one place stays empty."""
    places = data["harbors"]["positions"]
    return [f"e:{at['q']}:{at['r']}:{at['side']}" for at in places if players >= at.get("min_players", 0)]


@lru_cache
def _maps() -> list[ScenarioOut]:
    """Land, sea and harbor places. Terrain and numbers stay hidden: nobody may know them before the start."""
    maps = []
    for name in lobby.MAPS:
        scenario = lobby.scenario(name)
        data = scenario.data
        maps.append(
            ScenarioOut.model_validate(
                {
                    "id": name,
                    "players": data["players"],
                    "vp_target": data["vp_target"],
                    "shape": map_shape(scenario.topo),
                    "islands": {hex_id(entry): entry["island"] for entry in data["hexes"]},
                    "harbors": _harbors(data, data["players"]["max"]),
                    "harbors_for_three": _harbors(data, 3),
                }
            )
        )
    return maps


@router.get("/scenarios")
def scenarios() -> list[ScenarioOut]:
    return _maps()


async def _changed(db: Db, services: Services, user: User, found: tuple[Game, list[GameSeat]]) -> GameOut:
    """Save first, then tell: the open pages read the lobby from the database."""
    game, seats = found
    await db.commit()
    await services.rooms.tell(game.id)
    return game_out(game, seats, user, services.online(game.id))


@router.get("/games")
async def my_games(user: Me, db: Db, services: Shared) -> list[GameOut]:
    found = await lobby.my_games(db, user)
    return [game_out(game, seats, user, services.online(game.id)) for game, seats in found]


@router.post("/games", status_code=201)
async def create(user: Me, db: Db) -> GameOut:
    return game_out(*await lobby.create(db, user), user, set())


@router.get("/games/{game_id}")
async def one_game(game_id: UUID, user: Me, db: Db, services: Shared) -> GameOut:
    return game_out(*await lobby.load_mine(db, user, game_id), user, services.online(game_id))


@router.post("/games/code/{code}/join")
async def join(code: str, body: JoinGame, user: Me, db: Db, services: Shared) -> GameOut:
    return await _changed(db, services, user, await lobby.join(db, user, code, body.seat))


@router.post("/games/{game_id}/invites", status_code=204)
async def invite(game_id: UUID, body: NewInvite, user: Me, db: Db, services: Shared) -> None:
    await invites.invite(db, user, game_id, body.user_id)
    await db.commit()
    await services.rooms.tell(game_id)


@router.post("/games/{game_id}/invites/me/accept")
async def accept_invite(game_id: UUID, user: Me, db: Db, services: Shared) -> GameOut:
    return await _changed(db, services, user, await invites.accept(db, user, game_id))


@router.delete("/games/{game_id}/invites/me", status_code=204)
async def decline_invite(game_id: UUID, user: Me, db: Db, services: Shared) -> None:
    await invites.decline(db, user, game_id)
    await db.commit()
    await services.rooms.tell(game_id)


@router.patch("/games/{game_id}")
async def change_options(game_id: UUID, body: GameChange, user: Me, db: Db, services: Shared) -> GameOut:
    found = await lobby.change_options(
        db,
        user,
        game_id,
        scenario_id=body.scenario_id,
        vp_target=body.vp_target,
        player_count=body.player_count,
        timers=body.timers.model_dump(exclude_unset=True) if body.timers else None,
    )
    return await _changed(db, services, user, found)


@router.patch("/games/{game_id}/seats/me")
async def change_mine(game_id: UUID, body: MySeatChange, user: Me, db: Db, services: Shared) -> GameOut:
    found = await lobby.change_mine(db, user, game_id, body.seat, body.color_key)
    return await _changed(db, services, user, found)


@router.put("/games/{game_id}/seats/{number}")
async def set_seat(game_id: UUID, number: SeatNumber, body: SeatChange, user: Me, db: Db, services: Shared) -> GameOut:
    difficulty = body.difficulty if body.type == "bot" else None
    effort = body.effort if difficulty == AI_LEVEL else None
    if difficulty == AI_LEVEL:
        services.ai.need()
    found = await lobby.set_seat(db, user, game_id, number, difficulty, effort)
    return await _changed(db, services, user, found)


@router.patch("/games/{game_id}/seats/{number}/color")
async def change_seat_color(
    game_id: UUID, number: SeatNumber, body: SeatColorChange, user: Me, db: Db, services: Shared
) -> GameOut:
    """The host gives the bot on a seat another colour. Only in the waiting room."""
    return await _changed(db, services, user, await lobby.change_bot_color(db, user, game_id, number, body.color_key))


@router.patch("/games/{game_id}/bots", status_code=204)
async def change_bots(game_id: UUID, body: BotChange, user: Me, db: Db, services: Shared) -> None:
    """How the bots play. The host can change it in the waiting room and in the running game."""
    changes = body.model_dump(exclude_none=True)
    game, _ = await lobby.load_mine(db, user, game_id)
    if game.status == "lobby":
        await lobby.change_bots(db, user, game_id, changes)
        await db.commit()
        await services.rooms.tell(game_id)
    else:
        await (await _running(db, services, game_id)).change_bots(user.id, changes)


@router.post("/games/{game_id}/talk", status_code=204)
async def talk(game_id: UUID, body: LobbyTalkIn, user: Me, db: Db, services: Shared) -> None:
    """Only in the waiting room. In a running game, messages come over the live connection."""
    await lobby_talk.say(db, services.talk_speed, user, game_id, body.text)
    await db.commit()
    await services.rooms.tell(game_id)


@router.post("/games/{game_id}/start")
async def start_game(game_id: UUID, user: Me, db: Db, services: Shared) -> GameOut:
    return await _changed(db, services, user, await start.start(db, services.ai, user, game_id))


@router.post("/games/{game_id}/leave", status_code=204)
async def leave(game_id: UUID, user: Me, db: Db, services: Shared) -> None:
    """In the waiting room, the seat is open again. In a running game, this is for good."""
    game, _ = await lobby.load_mine(db, user, game_id)
    if game.status == "lobby":
        await lobby.leave(db, user, game_id)
        await db.commit()
        await services.rooms.tell(game_id)
    else:
        await (await _running(db, services, game_id)).leave(user.id)


async def _running(db: Db, services: Services, game_id: UUID) -> LiveGame:
    """The game saves its own changes, so this request has to finish its transaction first."""
    await db.commit()
    return await services.games.get(game_id)


@router.post("/games/{game_id}/seats/{number}/bot", status_code=204)
async def give_to_bot(game_id: UUID, number: SeatNumber, body: GiveToBot, user: Me, db: Db, services: Shared) -> None:
    await (await _running(db, services, game_id)).give_to_bot(user.id, number)


@router.post("/games/{game_id}/seats/me/return", status_code=204)
async def take_back(game_id: UUID, user: Me, db: Db, services: Shared) -> None:
    await (await _running(db, services, game_id)).take_back(user.id)


@router.post("/games/{game_id}/end", status_code=204)
async def end_game(game_id: UUID, user: Me, db: Db, services: Shared) -> None:
    await (await _running(db, services, game_id)).end(user.id)


@router.get("/games/{game_id}/dice")
async def dice(game_id: UUID, user: Me, db: Db) -> DiceOut:
    await lobby.load_mine(db, user, game_id)
    return DiceOut(counts=await store.dice_counts(db, game_id))


@router.get("/games/{game_id}/comments")
async def comments(game_id: UUID, user: Me, db: Db) -> list[CommentOut]:
    """Why the AI bots moved as they did, for everybody who played. It can tell hidden cards, so only at the end."""
    game, _ = await lobby.load_mine(db, user, game_id)
    if game.status != "finished":
        raise ServiceError("FORBIDDEN")
    return [CommentOut(seat=seat, turn=turn, text=text) for seat, turn, text in await store.comments(db, game_id)]


@router.post("/games/{game_id}/reports", status_code=204)
async def report(game_id: UUID, body: ReportIn, user: Me, db: Db, services: Shared) -> None:
    (await _running(db, services, game_id)).report(user.id, body.text)
