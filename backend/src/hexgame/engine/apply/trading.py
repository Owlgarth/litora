"""Apply events for trades with the bank and between players."""

from typing import Any

from hexgame.engine.apply.tools import move
from hexgame.engine.state import GameState, TradeOffer


def bank_traded(state: GameState, event: Any) -> None:
    """Move the given cards to the bank and the received cards to their owner (TRD-21)."""
    move(state, event.give, event.seat, None)
    move(state, event.receive, None, event.seat)


def trade_offered(state: GameState, event: Any) -> None:
    """Add an open offer and advance its ID counter (TRD-13)."""
    state.counters["offer"] = int(event.offer_id.removeprefix("t:"))
    state.trade_offers[event.offer_id] = TradeOffer(
        id=event.offer_id,
        seat=event.seat,
        give=dict(event.give),
        receive=dict(event.receive),
        to=list(event.to),
        replies_to=event.replies_to,
    )


def trade_responded(state: GameState, event: Any) -> None:
    """Put the responding seat in exactly one response list (TRD-13)."""
    offer = state.trade_offers[event.offer_id]
    offer.accepted = [seat for seat in offer.accepted if seat != event.seat]
    offer.declined = [seat for seat in offer.declined if seat != event.seat]
    if event.response == "accept":
        offer.accepted.append(event.seat)
    else:
        offer.declined.append(event.seat)


def trade_executed(state: GameState, event: Any) -> None:
    """Move both sides from the offer maker's view and close the offer (TRD-13)."""
    move(state, event.give, event.seat, event.with_seat)
    move(state, event.receive, event.with_seat, event.seat)
    del state.trade_offers[event.offer_id]


def trade_cancelled(state: GameState, event: Any) -> None:
    """Remove a closed offer (TRD-13)."""
    del state.trade_offers[event.offer_id]


APPLY = {
    "BankTraded": bank_traded,
    "TradeOffered": trade_offered,
    "TradeResponded": trade_responded,
    "TradeExecuted": trade_executed,
    "TradeCancelled": trade_cancelled,
}
