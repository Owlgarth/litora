"""Handlers for the events of progress cards. The first card of a deck lies on top."""

from collections.abc import Callable
from typing import Any

from hexgame.engine.events import (
    CommodityExchangeStarted,
    MerchantPlaced,
    NumberTokensSwapped,
    ProgressCardDiscarded,
    ProgressCardDrawn,
    ProgressCardPlayed,
    ProgressCardReturned,
    ProgressCardStolen,
    TradeRateBoosted,
    VpCardRevealed,
)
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


def progress_card_played(state: GameState, event: ProgressCardPlayed) -> None:
    """The card lies on the table until everything it leads to is done (PC-08)."""
    state.players[event.seat].progress_hand.remove(event.card_id)
    state.card_in_play = event.card_id


def progress_card_returned(state: GameState, event: ProgressCardReturned) -> None:
    """Put a played card under its own deck (PC-05)."""
    state.card_in_play = None
    state.decks[event.track].append(event.card_id)


def progress_card_stolen(state: GameState, event: ProgressCardStolen) -> None:
    if event.card_id is not None:
        state.players[event.from_seat].progress_hand.remove(event.card_id)
        state.players[event.to_seat].progress_hand.append(event.card_id)


def trade_rate_boosted(state: GameState, event: TradeRateBoosted) -> None:
    if event.card_type not in state.turn.rate_boosts:
        state.turn.rate_boosts.append(event.card_type)


def commodity_exchange_started(state: GameState, event: CommodityExchangeStarted) -> None:
    state.turn.exchange_targets = list(event.targets)


def merchant_placed(state: GameState, event: MerchantPlaced) -> None:
    """Move the Trader and give it to its new owner (TRD-33)."""
    state.board.merchant_hex = state.topo.hex_index[event.hex]
    state.board.merchant_owner = event.seat


def number_tokens_swapped(state: GameState, event: NumberTokensSwapped) -> None:
    state.board.hex_number[state.topo.hex_index[event.hex_a]] = event.number_a
    state.board.hex_number[state.topo.hex_index[event.hex_b]] = event.number_b


APPLY: dict[str, Callable[[GameState, Any], None]] = {
    "ProgressCardDrawn": progress_card_drawn,
    "VpCardRevealed": vp_card_revealed,
    "ProgressCardDiscarded": progress_card_discarded,
    "ProgressCardPlayed": progress_card_played,
    "ProgressCardReturned": progress_card_returned,
    "ProgressCardStolen": progress_card_stolen,
    "TradeRateBoosted": trade_rate_boosted,
    "NumberTokensSwapped": number_tokens_swapped,
    "CommodityExchangeStarted": commodity_exchange_started,
    "MerchantPlaced": merchant_placed,
}
