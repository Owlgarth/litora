"""What every progress card has, and small questions that several cards ask."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, NoReturn

from hexgame.engine.context import Context, refuse
from hexgame.engine.queries import hand_size, opponents
from hexgame.engine.scoring import compute_vp
from hexgame.engine.state import GameState
from hexgame.engine.words import ErrorCode, Json


def no_options(state: GameState, seat: int) -> Json:
    """The options of a card without parameters."""
    return {}


@dataclass(frozen=True, slots=True)
class Card:
    playable: Callable[[GameState, int], bool]  # whether the card can do anything at all (PC-05)
    play: Callable[[Context, int, Json], None]  # gets the parameters
    options: Callable[[GameState, int], Json] = no_options  # for each parameter the values to choose from


def bad(rule: str = "PC-08") -> NoReturn:
    """Refuse wrong parameters."""
    refuse(ErrorCode.INVALID_PARAMS, rule)


def one_of(
    name: str, values: Callable[[GameState, int], list[Any]], play: Callable[[Context, int, Json], None]
) -> Card:
    """A card with one parameter. It can do something if there is a value for it."""
    return Card(lambda state, seat: bool(values(state, seat)), play, lambda state, seat: {name: values(state, seat)})


def target_of(params: Json, seats: list[int], rule: str) -> int:
    """The opponent named in the parameters, who has to be one of `seats`."""
    target = params.get("target")
    if type(target) is not int or target not in seats:
        bad(rule)
    return target


def with_cards(state: GameState, seat: int) -> list[int]:
    """Opponents with at least 1 resource or commodity, in turn order."""
    return [other for other in opponents(state, seat) if hand_size(state, other) > 0]


def leaders(state: GameState, seat: int) -> list[int]:
    """Opponents with cards who have more points than the seat right now (VP-03)."""
    points = compute_vp(state, seat)
    return [other for other in with_cards(state, seat) if compute_vp(state, other) > points]
