"""Small questions that several rule files ask about the same state."""

from collections.abc import Callable, Iterator
from typing import cast

from hexgame.engine.constants import CARD_TYPES, PROGRESS_HAND_LIMIT, RESOURCES, SETTLEMENT_GETS
from hexgame.engine.state import GameState, Knight
from hexgame.engine.words import Cards, CardType, RouteKind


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


def other_end(state: GameState, edge: int, vertex: int) -> int:
    """The Crossing at the other end of a Path."""
    first, second = state.topo.edge_vertices[edge]
    return second if vertex == first else first


def knights_of(state: GameState, seat: int) -> list[tuple[int, Knight]]:
    """The seat's knights on the board, sorted by Crossing index."""
    found = [(vertex, knight) for vertex, knight in state.board.knights.items() if knight.owner == seat]
    return sorted(found, key=lambda item: item[0])


def reachable(state: GameState, seat: int, start: int) -> set[int]:
    """Crossings a knight can travel to over the seat's roads and ships, whatever stands there (KN-23)."""
    # A Crossing reached by road can go on differently than one reached by ship, so both count as separate places.
    seen: set[tuple[int, RouteKind]] = set()
    frontier: list[tuple[int, RouteKind | None]] = [(start, None)]
    while frontier:
        vertex, arrived_by = frontier.pop()
        for edge, kind in routes_at(state, seat, vertex):
            # rule: KN-23 and SEA-07. Only an own building joins a road and a ship.
            if arrived_by is not None and kind != arrived_by and not own_building(state, seat, vertex):
                continue
            step = (other_end(state, edge, vertex), kind)
            if step in seen:
                continue
            seen.add(step)
            # rule: KN-23. A knight can end at an opponent's piece, but not go on from there.
            if not taken_by_opponent(state, seat, step[0]):
                frontier.append(step)
    return {vertex for vertex, _ in seen} - {start}


def owners_at_hex(state: GameState, hex: int) -> set[int]:
    """Owners of buildings at the corners of a Tile."""
    return {
        building.owner
        for vertex in state.topo.hex_vertices[hex]
        if (building := state.board.buildings.get(vertex)) is not None
    }


def ship_owners_at_hex(state: GameState, hex: int) -> set[int]:
    """Owners of ships on the sides of a Tile."""
    return {
        piece.owner
        for edge in state.topo.hex_edges[hex]
        if (piece := state.board.routes.get(edge)) is not None and piece.kind == "ship"
    }


def bank_resources(state: GameState) -> int:
    """How many resource cards the bank holds in total."""
    return sum(state.bank.get(card, 0) for card in RESOURCES)


def hex_resource(state: GameState, hex: int) -> CardType | None:
    """The resource of a hex, or None for sea, desert and gold."""
    gets = SETTLEMENT_GETS.get(state.board.hex_terrain[hex], {})
    return next(iter(gets), None)


def opponents(state: GameState, seat: int) -> list[int]:
    """The other seats in turn order from `seat`."""
    return [other for other in turn_order(state, seat) if other != seat]


def hand_size(state: GameState, seat: int) -> int:
    """How many cards a seat holds."""
    return total(state.players[seat].hand)


def over_limit(state: GameState, seat: int) -> int:
    """How many progress cards the seat holds above the limit. VP cards lie open and do not count (DIC-07)."""
    return max(0, len(state.players[seat].progress_hand) - PROGRESS_HAND_LIMIT)


def total(cards: Cards) -> int:
    """How many cards a pile holds."""
    return sum(cards.values())


def valid_cards(value: object, types: tuple[str, ...] = CARD_TYPES) -> Cards | None:
    """Validate a JSON card pile, rejecting booleans and other non-integers."""
    if not isinstance(value, dict):
        return None
    cards: Cards = {}
    for card, number in value.items():
        if not isinstance(card, str) or card not in types or type(number) is not int or number < 1:
            return None
        cards[cast(CardType, card)] = number
    return cards


def taken_by_opponent(state: GameState, seat: int, vertex: int) -> bool:
    """Whether an opponent's building or knight stands on a Crossing."""
    building = state.board.buildings.get(vertex)
    knight = state.board.knights.get(vertex)
    return (building is not None and building.owner != seat) or (knight is not None and knight.owner != seat)


def cities(state: GameState, seat: int, *, without_metropolis: bool = False) -> list[int]:
    """Crossings with a City of the seat, sorted. A laid-down City counts as a settlement (BAR-12)."""
    return sorted(
        vertex
        for vertex, building in state.board.buildings.items()
        if building.owner == seat and building.kind == "city" and not (without_metropolis and building.metropolis)
    )


def own_building(state: GameState, seat: int, vertex: int) -> bool:
    """Whether the seat has a building on a Crossing."""
    building = state.board.buildings.get(vertex)
    return building is not None and building.owner == seat


def track_length(state: GameState) -> int:
    """How many steps the Raiders need for the next attack. The map can give the first one its own number (BAR-01)."""
    first = state.config.barbarian_first_track_length
    return first if first and not state.attacks_count else state.config.barbarian_track_length
