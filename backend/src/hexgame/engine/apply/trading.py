"""Apply events for trades with the bank."""

from typing import Any

from hexgame.engine.apply.tools import move
from hexgame.engine.state import GameState


def bank_traded(state: GameState, event: Any) -> None:
    """Move the given cards to the bank and the received cards to their owner (TRD-21)."""
    move(state, event.give, event.seat, None)
    move(state, event.receive, None, event.seat)


APPLY = {"BankTraded": bank_traded}
