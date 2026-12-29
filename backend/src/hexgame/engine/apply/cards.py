"""Handlers for card events."""

from collections.abc import Callable
from typing import Any

from hexgame.engine.apply.tools import move
from hexgame.engine.events import (
    CardsDiscarded,
    CardStolen,
    CardsTransferred,
    CommodityExchanged,
    DiscoveryRewardGranted,
    FreeResourceChosen,
    GoldChosen,
    ResourcesProduced,
    ShortageApplied,
)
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


def gold_chosen(state: GameState, event: GoldChosen) -> None:
    """Move the cards chosen for a Gold Field from the bank to their owner (SEA-15, SEA-37)."""
    move(state, event.cards, None, event.seat)


def discovery_reward_granted(state: GameState, event: DiscoveryRewardGranted) -> None:
    """Pay the player who revealed a Tile (SEA-37)."""
    move(state, event.cards, None, event.seat)


def cards_transferred(state: GameState, event: CardsTransferred) -> None:
    """Move the cards that a progress card gives to a player. Without a giver, they come from the bank."""
    move(state, event.cards, event.from_seat, event.to_seat)


def commodity_exchanged(state: GameState, event: CommodityExchanged) -> None:
    """Swap a resource for a commodity. Without a commodity no card moves, but the offer is used up."""
    state.turn.exchange_targets.remove(event.target)
    if event.commodity is not None:
        move(state, {event.resource: 1}, event.seat, event.target)
        move(state, {event.commodity: 1}, event.target, event.seat)


def cards_discarded(state: GameState, event: CardsDiscarded) -> None:
    """Return the chosen cards to the bank (ROB-02)."""
    move(state, event.cards, event.seat, None)


def card_stolen(state: GameState, event: CardStolen) -> None:
    """Move the drawn card and advance the steal stream position (ROB-05)."""
    move(state, {event.card_type: 1}, event.from_seat, event.to_seat)
    state.counters["steal"] = event.steal_no


APPLY: dict[str, Callable[[GameState, Any], None]] = {
    "ResourcesProduced": resources_produced,
    "ShortageApplied": shortage_applied,
    "FreeResourceChosen": free_resource_chosen,
    "GoldChosen": gold_chosen,
    "DiscoveryRewardGranted": discovery_reward_granted,
    "CardsTransferred": cards_transferred,
    "CommodityExchanged": commodity_exchanged,
    "CardsDiscarded": cards_discarded,
    "CardStolen": card_stolen,
}
