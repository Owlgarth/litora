"""The waiting room: everything that is decided before a game starts."""

import uuid
from collections.abc import Iterable
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.bots.runner import OFFERS_PER_TURN
from hexgame.db.tables import Game, GameSeat, Invite, User
from hexgame.engine.scenario import Scenario, load_scenario
from hexgame.engine.version import ENGINE_VERSION
from hexgame.services.accounts import CODE_LETTERS, new_code
from hexgame.services.errors import ServiceError

MAPS = ("the_bay", "four_corners", "three_large_islands", "long_shore")
# A new player gets the first one that is free. The same names as ColorKey in the API.
COLORS = (
    "yellow",
    "violet",
    "magenta",
    "black",
    "lime",
    "mint",
    "turquoise",
    "cyan",
    "periwinkle",
    "navy",
    "plum",
    "orchid",
    "rose",
    "coral",
    "burgundy",
    "olive",
)
BOT_NAMES = ("Ida", "Bo", "Nils", "Mara", "Tove", "Emil")  # by seat
NO_LIMITS: dict[str, Any] = {"turn_timeout_s": None, "decision_timeout_s": None, "trade_wait_s": 30}
BOT_OPTIONS: dict[str, Any] = {"offers_per_turn": OFFERS_PER_TURN, "speed": "normal"}  # until the host changes them
GAMES_IN_LIST = 50
TUTORIAL = "tutorial"  # the map of a tutorial game. It takes a few minutes and always begins anew, so no list shows it

type Seats = list[GameSeat]


# --- Reading ---


@lru_cache
def scenario(name: str) -> Scenario:
    return load_scenario(name)


async def load(db: AsyncSession, game_id: uuid.UUID, *, change: bool = True) -> tuple[Game, Seats]:
    """The game and its seats. With change=True, nobody else can change them until the end of the transaction."""
    query = select(Game).where(Game.id == game_id)
    if change:
        # The same request may have read the game before. What others have saved since then must not be lost.
        query = query.with_for_update().execution_options(populate_existing=True)
    game = await db.scalar(query)
    if game is None:
        raise ServiceError("NOT_FOUND")
    seats = await db.scalars(select(GameSeat).where(GameSeat.game_id == game_id).order_by(GameSeat.seat))
    return game, list(seats)


async def load_mine(db: AsyncSession, user: User, game_id: uuid.UUID) -> tuple[Game, Seats]:
    """One of my games, only to look at it."""
    game, seats = await load(db, game_id, change=False)
    seat_of(seats, user)
    return game, seats


async def my_games(db: AsyncSession, user: User) -> list[tuple[Game, Seats]]:
    """The newest first."""
    mine = select(GameSeat.game_id).where(GameSeat.user_id == user.id)
    query = (
        select(Game)
        .where(Game.id.in_(mine), Game.scenario_id != TUTORIAL)
        .order_by(Game.created_at.desc(), Game.id.desc())
    )
    games = list(await db.scalars(query.limit(GAMES_IN_LIST)))
    seats: dict[uuid.UUID, Seats] = {game.id: [] for game in games}
    for seat in await db.scalars(select(GameSeat).where(GameSeat.game_id.in_(seats)).order_by(GameSeat.seat)):
        seats[seat.game_id].append(seat)
    return [(game, seats[game.id]) for game in games]


def seat_of(seats: Seats, user: User) -> GameSeat:
    for seat in seats:
        if seat.user_id == user.id:
            return seat
    raise ServiceError("NOT_IN_GAME")


def bot_options(game: Game) -> dict[str, Any]:
    """How the bots play. Games from before these settings have the defaults."""
    return BOT_OPTIONS | game.bot_options


def can_start(game: Game, seats: Seats) -> bool:
    return game.status == "lobby" and all(seat.controller != "open" for seat in seats)


# --- Changing ---


async def create(db: AsyncSession, user: User) -> tuple[Game, Seats]:
    """The host, one open seat and two Easy bots."""
    code = new_code(6)
    while await db.scalar(select(Game.id).where(Game.invite_code == code)):
        code = new_code(6)
    game = Game(
        id=uuid.uuid7(),
        status="lobby",
        invite_code=code,
        host_user_id=user.id,
        player_count=4,
        timers=NO_LIMITS,
        engine_version=ENGINE_VERSION,
    )
    _use_map(game, MAPS[0])
    db.add(game)
    await db.flush()
    seats = [_open_seat(game, number) for number in range(4)]
    _sit_down(seats[0], user, _free_color(seats))
    for seat in seats[2:]:
        _use_bot(seats, seat, "easy")
    db.add_all(seats)
    await _saved(db, game)
    return game, seats


async def join(db: AsyncSession, user: User, code: str, number: int | None) -> tuple[Game, Seats]:
    """Take the chosen seat, or the first open one. Who is in the game already stays where they are."""
    typed = code.upper()
    if set(typed) - set(CODE_LETTERS):
        raise ServiceError("INVALID_CODE")
    game_id = await db.scalar(select(Game.id).where(Game.invite_code == typed))
    if game_id is None:
        raise ServiceError("INVALID_CODE")
    return await join_game(db, user, game_id, number)


async def join_game(db: AsyncSession, user: User, game_id: uuid.UUID, number: int | None) -> tuple[Game, Seats]:
    """By the code or by an invitation."""
    game, seats = await load(db, game_id)
    if any(seat.user_id == user.id for seat in seats):
        return game, seats
    only_lobby(game)
    if all(seat.controller != "open" for seat in seats):
        raise ServiceError("GAME_FULL")
    _sit_down(_open_at(seats, number), user, _free_color(seats))
    await db.execute(delete(Invite).where(Invite.game_id == game.id, Invite.to_user_id == user.id))
    await _saved(db, game)
    return game, seats


async def change_mine(
    db: AsyncSession, user: User, game_id: uuid.UUID, number: int | None, color: str | None
) -> tuple[Game, Seats]:
    """Everybody chooses their own seat and colour."""
    game, seats = await load(db, game_id)
    mine = seat_of(seats, user)
    only_lobby(game)
    if number is not None and number != mine.seat:
        mine = await _move(db, mine, _open_at(seats, number))
    if color is not None:
        await _choose_color(db, seats, mine, color)
    await _saved(db, game)
    return game, seats


async def set_seat(
    db: AsyncSession, user: User, game_id: uuid.UUID, number: int, difficulty: str | None, effort: str | None = None
) -> tuple[Game, Seats]:
    """The host puts a bot on a seat, or opens it with None. Nobody can be sent away. `effort` is for an AI bot."""
    game, seats = await load_as_host(db, user, game_id)
    if number >= len(seats):
        raise ServiceError("NOT_FOUND")
    seat = seats[number]
    if seat.controller == "human":
        raise ServiceError("SEAT_TAKEN")
    if difficulty is None:
        _clear(seat)
    else:
        _use_bot(seats, seat, difficulty, effort)
    await _saved(db, game)
    return game, seats


async def change_bot_color(
    db: AsyncSession, user: User, game_id: uuid.UUID, number: int, color: str
) -> tuple[Game, Seats]:
    """The host gives the bot on a seat another colour. What a person has stays theirs; two bots trade."""
    game, seats = await load_as_host(db, user, game_id)
    if number >= len(seats):
        raise ServiceError("NOT_FOUND")
    seat = seats[number]
    if seat.controller != "bot":
        raise ServiceError("SEAT_TAKEN" if seat.controller == "human" else "INVALID_PARAMS")
    await _choose_color(db, seats, seat, color)
    await _saved(db, game)
    return game, seats


async def change_options(
    db: AsyncSession,
    user: User,
    game_id: uuid.UUID,
    *,
    scenario_id: str | None,
    vp_target: int | None,
    player_count: int | None,
    timers: dict[str, Any] | None,
) -> tuple[Game, Seats]:
    """The host changes the options that are not None. The map and the number of players always fit together (SEA-41): a
    new map changes the number, and a new number the map, if it has to."""
    game, seats = await load_as_host(db, user, game_id)
    if scenario_id is not None and scenario_id != game.scenario_id:
        _use_map(game, scenario_id)
        player_count = player_count or _nearest_count(scenario_id, game.player_count)
    if player_count is not None and _nearest_count(game.scenario_id, player_count) != player_count:
        _use_map(game, next(name for name in MAPS if _nearest_count(name, player_count) == player_count))
    if vp_target is not None:
        game.rules_config = game.rules_config | {"vp_target": vp_target}
    if timers is not None:
        game.timers = game.timers | timers
    if player_count is not None and player_count != game.player_count:
        game.player_count = player_count
        while len(seats) > player_count:
            await _remove_last_seat(db, seats)
        while len(seats) < player_count:
            seats.append(_open_seat(game, len(seats)))
            db.add(seats[-1])
    await _saved(db, game)
    return game, seats


async def change_bots(db: AsyncSession, user: User, game_id: uuid.UUID, changes: dict[str, Any]) -> None:
    """Only in the waiting room. A running game changes its own settings, see LiveGame.change_bots."""
    game, _ = await load_as_host(db, user, game_id)
    use_bot_options(game, changes)
    await _saved(db, game)


async def leave(db: AsyncSession, user: User, game_id: uuid.UUID) -> None:
    """The seat is open again. Without people, the waiting room disappears."""
    game, seats = await load(db, game_id)
    mine = seat_of(seats, user)
    only_lobby(game)
    others = [seat for seat in seats if seat.controller == "human" and seat is not mine]
    if not others:
        await db.execute(delete(Game).where(Game.id == game.id))
        return
    if game.host_user_id == user.id:
        longest = min(others, key=lambda seat: (seat.joined_at or datetime.now(UTC), seat.seat))
        assert longest.user_id is not None
        game.host_user_id = longest.user_id
    _clear(mine)
    await _saved(db, game)


# --- Parts of the changes ---


def only_lobby(game: Game) -> None:
    if game.status != "lobby":
        raise ServiceError("GAME_ALREADY_STARTED")


async def load_as_host(db: AsyncSession, user: User, game_id: uuid.UUID) -> tuple[Game, Seats]:
    game, seats = await load(db, game_id)
    seat_of(seats, user)
    if game.host_user_id != user.id:
        raise ServiceError("FORBIDDEN")
    only_lobby(game)
    return game, seats


async def _saved(db: AsyncSession, game: Game) -> None:
    """Write everything, and read the time of the change, which comes from the database."""
    game.updated_at = func.now()
    await db.flush()
    await db.refresh(game)
    open_seat = select(GameSeat.seat).where(GameSeat.game_id == game.id, GameSeat.controller == "open")
    if await db.scalar(open_seat.limit(1)) is None:
        await forget_invites(db, game.id)


async def forget_invites(db: AsyncSession, game_id: uuid.UUID) -> None:
    await db.execute(delete(Invite).where(Invite.game_id == game_id))


def _use_map(game: Game, name: str) -> None:
    """Keeps the whole map file, so that later changes of a map never touch old games."""
    data: dict[str, Any] = scenario(name).data
    game.scenario_id, game.scenario_version, game.scenario_def = name, data["version"], data
    game.rules_config = scenario(name).settings()


def _nearest_count(name: str, count: int) -> int:
    """This number of players, or the nearest one that the map allows."""
    allowed = scenario(name).data["players"]
    return int(min(max(count, allowed["min"]), allowed["max"]))


def use_bot_options(game: Game, changes: dict[str, Any]) -> None:
    """How long bots wait for people belongs to the timers. Only a new dictionary is saved."""
    changes = dict(changes)
    if "trade_wait_s" in changes:
        game.timers = game.timers | {"trade_wait_s": changes.pop("trade_wait_s")}
    game.bot_options = game.bot_options | changes


def _open_seat(game: Game, number: int) -> GameSeat:
    return GameSeat(game_id=game.id, seat=number, controller="open")


def _open_at(seats: Seats, number: int | None) -> GameSeat:
    for seat in seats:
        if seat.controller == "open" and number in (None, seat.seat):
            return seat
    raise ServiceError("SEAT_TAKEN")


def _clear(seat: GameSeat) -> None:
    seat.controller = "open"
    seat.user_id = seat.bot_difficulty = seat.bot_effort = seat.display_name = None
    seat.color_key = seat.joined_at = None


def _sit_down(seat: GameSeat, user: User, color: str) -> None:
    _clear(seat)
    seat.controller, seat.user_id, seat.display_name = "human", user.id, user.nickname
    seat.color_key, seat.joined_at = color, datetime.now(UTC)


def _use_bot(seats: Seats, seat: GameSeat, difficulty: str, effort: str | None = None) -> None:
    color = seat.color_key or _free_color(seats)
    _clear(seat)
    seat.controller, seat.bot_difficulty, seat.display_name = "bot", difficulty, BOT_NAMES[seat.seat]
    seat.bot_effort, seat.color_key = effort, color


def _free_color(seats: Iterable[GameSeat]) -> str:
    taken = {seat.color_key for seat in seats}
    return next(color for color in COLORS if color not in taken)


async def _choose_color(db: AsyncSession, seats: Seats, seat: GameSeat, color: str) -> None:
    for other in seats:
        if other is not seat and other.color_key == color:
            if other.controller == "human":
                raise ServiceError("COLOR_TAKEN")
            await _swap_colors(db, seat, other)  # a bot trades with the seat
            return
    seat.color_key = color


async def _swap_colors(db: AsyncSession, one: GameSeat, other: GameSeat) -> None:
    """The database allows each colour only once at every moment, so one seat has none of them in between."""
    first, second = one.color_key, other.color_key
    other.color_key = "-"
    await db.flush()
    one.color_key = second
    await db.flush()
    other.color_key = first


async def _move(db: AsyncSession, old: GameSeat, new: GameSeat) -> GameSeat:
    """A person takes everything along. The database allows only one seat per person at every moment."""
    person = (old.user_id, old.display_name, old.color_key, old.joined_at)
    _clear(old)
    _clear(new)
    await db.flush()
    new.controller = "human"
    new.user_id, new.display_name, new.color_key, new.joined_at = person
    return new


async def _remove_last_seat(db: AsyncSession, seats: Seats) -> None:
    """A person on the last seat moves to an open one, or takes the place of a bot."""
    last = seats[-1]
    if last.controller == "human":
        free = [seat for seat in seats[:-1] if seat.controller != "human"]
        if not free:
            raise ServiceError("GAME_FULL")
        await _move(db, last, min(free, key=lambda seat: seat.controller != "open"))
    seats.remove(last)
    await db.delete(last)
