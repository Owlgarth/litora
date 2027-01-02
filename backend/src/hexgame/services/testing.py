"""Test games: prepared positions that behave like real games, and changes while they run."""

import json
import secrets
import uuid
from dataclasses import asdict
from datetime import UTC, datetime
from typing import cast, get_args

from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.tables import Game, GameSeat, Move, User
from hexgame.engine.apply import apply_event
from hexgame.engine.clone import clone
from hexgame.engine.constants import CARD_TYPES
from hexgame.engine.engine import Done
from hexgame.engine.events import TestSituationLoaded, TestStateChanged
from hexgame.engine.invariants import check_invariants
from hexgame.engine.new_game import empty_state
from hexgame.engine.queries import track_length
from hexgame.engine.serialize import to_canonical_json
from hexgame.engine.state import GameState, SeatInfo
from hexgame.engine.testkit.builder import practice_board
from hexgame.engine.testkit.situations import ALL, Roll, load
from hexgame.engine.version import ENGINE_VERSION
from hexgame.engine.words import EventDie, Json
from hexgame.services import lobby, store
from hexgame.services.errors import ServiceError

EVENT_FACES = get_args(EventDie.__value__)


async def create(db: AsyncSession, user: User, name: str) -> tuple[Game, lobby.Seats]:
    """A game that begins with this position. The user plays one seat, and Easy bots play all others."""
    if name not in ALL:
        raise ServiceError("NOT_FOUND")
    position, _ = load(name)
    return await open_position(db, user, ALL[name].seat, name, position)


async def open_position(
    db: AsyncSession,
    user: User,
    mine: int,
    name: str,
    position: GameState,
    *,
    scenario_id: str | None = None,
    is_test: bool = True,
    seed: bytes | None = None,
) -> tuple[Game, lobby.Seats]:
    """A running game on the practice map that begins with this position. The user has the seat `mine`."""
    scenario, _ = practice_board()
    game = Game(
        id=uuid.uuid7(),
        status="lobby",
        host_user_id=user.id,
        player_count=len(position.players),
        scenario_id=scenario_id or scenario.id,
        scenario_version=scenario.data["version"],
        scenario_def=scenario.data,
        rules_config=asdict(position.config),
        is_test=is_test,
        timers=lobby.NO_LIMITS,
        engine_version=ENGINE_VERSION,
    )
    db.add(game)
    await db.flush()
    seats = [_seat(game, number, user if number == mine else None) for number in range(game.player_count)]
    db.add_all(seats)
    await db.flush()

    infos = [SeatInfo(player.controller, player.difficulty) for player in position.players]
    before = empty_state(scenario, infos, position.config)
    # A copy as plain data, so that nothing can change the event later.
    event = TestSituationLoaded(name, cast(Json, json.loads(to_canonical_json(position))))
    after = clone(before)
    apply_event(after, event)
    fields = {
        "status": "in_progress",
        "started_at": datetime.now(UTC),
        "rng_seed": seed or secrets.token_bytes(32),
        "bot_seed": secrets.randbits(62),
    }
    command: Json = {"kind": "test_situation" if is_test else "prepared_game", "name": name}
    await store.append(db, game.id, store.NewMove(0, before, after, [event], command, _SYSTEM, game_fields=fields))
    await db.refresh(game)
    return game, seats


_SYSTEM = store.Actor("system")


def _seat(game: Game, number: int, user: User | None) -> GameSeat:
    return GameSeat(
        game_id=game.id,
        seat=number,
        controller="human" if user else "bot",
        user_id=user.id if user else None,
        bot_difficulty=None if user else "easy",
        display_name=user.nickname if user else lobby.BOT_NAMES[number],
        color_key=lobby.COLORS[number],
        joined_at=datetime.now(UTC) if user else None,
    )


async def prepared_rolls(db: AsyncSession, game: Game) -> list[Roll]:
    """The next rolls of a test game. Later ones are a part of the saved moves."""
    if not game.is_test or game.head_step:
        return []
    first = await db.get(Move, (game.id, 0))
    assert first is not None
    return load(first.command["name"])[1]


# --- Changes while the game runs ---


def refuse_unless(condition: bool) -> None:
    if not condition:
        raise ServiceError("INVALID_PARAMS")


def _is_number(value: object, low: int, high: int) -> bool:
    return type(value) is int and low <= value <= high  # True is an int too, but not a number here


def roll(data: Json) -> Roll:
    marked, plain, event = data.get("marked"), data.get("plain"), data.get("event")
    refuse_unless(_is_number(marked, 1, 6) and _is_number(plain, 1, 6) and event in EVENT_FACES)
    return cast(Roll, (marked, plain, event))


def switch(data: Json) -> bool:
    on = data.get("on")
    refuse_unless(type(on) is bool)
    return cast(bool, on)


def change(state: GameState, name: str, data: Json) -> Done:
    """Check the data, and then try the change with a copy. The checks of the engine find everything impossible."""
    refuse_unless(not state.pending and state.turn.phase != "GAME_OVER")
    seat_is_right = _is_number(data.get("seat"), 0, len(state.players) - 1)
    match name:
        case "give_cards" | "take_cards":
            cards = data.get("cards")
            refuse_unless(seat_is_right and isinstance(cards, dict) and bool(cards))
            for card, number in cast(Json, cards).items():
                refuse_unless(card in CARD_TYPES and _is_number(number, 1, 99))
            checked = {"seat": data["seat"], "cards": cards}
        case "next_progress_card":
            kind = data.get("card_type")
            refuse_unless(any(state.cards[card] == kind for deck in state.decks.values() for card in deck))
            checked = {"card_type": kind}
        case "raiders":
            refuse_unless(_is_number(data.get("position"), 0, track_length(state) - 1))
            checked = {"position": data["position"]}
        case "knights":
            refuse_unless(seat_is_right and type(data.get("active")) is bool)
            checked = {"seat": data["seat"], "active": data["active"]}
        case _:
            raise ServiceError("INVALID_PARAMS")
    after, event = clone(state), TestStateChanged(name, checked)
    apply_event(after, event)
    refuse_unless(not check_invariants(after))
    return Done(after, [event])
