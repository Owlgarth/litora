"""Handlers for the events of progress cards. The first card of a deck lies on top."""

from collections.abc import Callable
from typing import Any

from hexgame.engine.events import ProgressCardDiscarded, ProgressCardDrawn, VpCardRevealed
from hexgame.engine.state import GameState


def progress_card_drawn(state: GameState, event: ProgressCardDrawn) -> None:
    state.decks[event.track].remove(event.card_id)
    state.players[event.seat].progress_hand.append(event.card_id)


def vp_card_revealed(state: GameState, event: VpCardRevealed) -> None:
    """Lay a VP card open in front of its owner (DIC-06)."""
    state.decks[event.track].remove(event.card_id)
    state.players[event.seat].vp_cards.append(event.card_id)


def progress_card_discarded(state: GameState, event: ProgressCardDiscarded) -> None:
    """Put a card from the hand under its own deck (DIC-07)."""
    state.players[event.seat].progress_hand.remove(event.card_id)
    state.decks[event.track].append(event.card_id)


APPLY: dict[str, Callable[[GameState, Any], None]] = {
    "ProgressCardDrawn": progress_card_drawn,
    "VpCardRevealed": vp_card_revealed,
    "ProgressCardDiscarded": progress_card_discarded,
}
