"""Handlers for card events."""

from collections.abc import Callable
from typing import Any

from hexgame.engine.apply.tools import move
from hexgame.engine.events import FreeResourceChosen, ResourcesProduced, ShortageApplied
from hexgame.engine.queries import turn_order
from hexgame.engine.state import GameState


def resources_produced(state: GameState, event: ResourcesProduced) -> None:
    """Move the paid cards from the bank to their owners (PRD-06, PRD-07)."""
    for seat in turn_order(state):
        cards = event.gains.get(seat)
        if cards is not None:
            move(state, cards, None, seat)


def shortage_applied(_state: GameState, _event: ShortageApplied) -> None:
    """ShortageApplied records a shortage without changing the bank (PRD-07)."""


def free_resource_chosen(state: GameState, event: FreeResourceChosen) -> None:
    """Move a chosen free resource from the bank to its owner (PRD-08)."""
    if event.resource is not None:
        move(state, {event.resource: 1}, None, event.seat)


APPLY: dict[str, Callable[[GameState, Any], None]] = {
    "ResourcesProduced": resources_produced,
    "ShortageApplied": shortage_applied,
    "FreeResourceChosen": free_resource_chosen,
}
