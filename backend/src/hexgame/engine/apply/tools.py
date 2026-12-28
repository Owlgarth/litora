"""Small state changes shared by event handlers."""

from typing import cast

from hexgame.engine.state import GameState
from hexgame.engine.words import Cards, PieceKind


def add(pile: Cards, cards: Cards, sign: int = 1) -> None:
    """Add or remove cards, leaving no zero entries (the Cards contract)."""
    for card, count in cards.items():
        total = pile.get(card, 0) + sign * count
        if total:
            pile[card] = total
        else:
            pile.pop(card, None)


def move(state: GameState, cards: Cards, from_seat: int | None, to_seat: int | None) -> None:
    """Move cards between two hands, with None naming the bank."""
    source = state.bank if from_seat is None else state.players[from_seat].hand
    destination = state.bank if to_seat is None else state.players[to_seat].hand
    add(source, cards, -1)
    add(destination, cards)


def take_piece(state: GameState, seat: int, kind: PieceKind) -> None:
    """Take one piece from a player's supply."""
    state.players[seat].supply[kind] -= 1


def return_piece(state: GameState, seat: int, kind: PieceKind) -> None:
    """Return one piece to a player's supply."""
    state.players[seat].supply[kind] += 1


def knight_kind(level: int) -> PieceKind:
    """The supply key for a knight level."""
    return cast(PieceKind, f"knight_{level}")
