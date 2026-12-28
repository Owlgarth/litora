"""Small questions that several rule files ask about the same state."""

from collections.abc import Callable, Iterator

from hexgame.engine.constants import RESOURCES
from hexgame.engine.state import GameState, Knight
from hexgame.engine.words import Cards, RouteKind


def allowed(names: tuple[str, ...], check: Callable[[int], object | None]) -> list[str]:
    """Return the names whose indexed place has no problem."""
    return [name for index, name in enumerate(names) if check(index) is None]


def turn_order(state: GameState, start: int | None = None) -> list[int]:
    """Seats from `start`, upwards and around; the active seat is the default start."""
    first = state.turn.active if start is None else start
    count = len(state.players)
    return [(first + offset) % count for offset in range(count)]


def has(pile: Cards, cards: Cards) -> bool:
    """Whether `pile` contains every requested card."""
    return all(pile.get(card, 0) >= count for card, count in cards.items())


def is_free(state: GameState, vertex: int) -> bool:
    """A Crossing is free when neither a building nor a knight stands on it."""
    return vertex not in state.board.buildings and vertex not in state.board.knights


def routes_at(state: GameState, seat: int, vertex: int) -> Iterator[tuple[int, RouteKind]]:
    """The seat's own roads and ships ending at a Crossing, by edge index."""
    for edge in state.topo.vertex_edges[vertex]:
        piece = state.board.routes.get(edge)
        if piece is not None and piece.owner == seat:
            yield edge, piece.kind


def knights_of(state: GameState, seat: int) -> list[tuple[int, Knight]]:
    """The seat's knights on the board, sorted by Crossing index."""
    found = [(vertex, knight) for vertex, knight in state.board.knights.items() if knight.owner == seat]
    return sorted(found, key=lambda item: item[0])


def bank_resources(state: GameState) -> int:
    """How many resource cards the bank holds in total."""
    return sum(state.bank.get(card, 0) for card in RESOURCES)
