"""Apply the events that put buildings and roads on the board."""

from collections.abc import Callable
from typing import Any

from hexgame.engine.apply.tools import move, return_piece, take_piece
from hexgame.engine.events import (
    CityBuilt,
    CityWallBuilt,
    LongestRouteChanged,
    PirateMoved,
    RoadBuilt,
    RobberMoved,
    SettlementBuilt,
)
from hexgame.engine.state import Building, GameState, LongestRoute, RoutePiece


def road_built(state: GameState, event: RoadBuilt) -> None:
    move(state, event.cost, event.seat, None)
    take_piece(state, event.seat, "road")
    edge = state.topo.edge_index[event.edge]
    state.board.routes[edge] = RoutePiece(event.seat, "road")


def settlement_built(state: GameState, event: SettlementBuilt) -> None:
    move(state, event.cost, event.seat, None)
    take_piece(state, event.seat, "settlement")
    vertex = state.topo.vertex_index[event.vertex]
    state.board.buildings[vertex] = Building(event.seat, "settlement")


def city_built(state: GameState, event: CityBuilt) -> None:
    move(state, event.cost, event.seat, None)
    # rule: CMP-41 and BAR-12. A laid-down City already occupies the City piece.
    if not event.was_laid_down:
        take_piece(state, event.seat, "city")
        return_piece(state, event.seat, "settlement")
    vertex = state.topo.vertex_index[event.vertex]
    state.board.buildings[vertex] = Building(event.seat, "city")


def city_wall_built(state: GameState, event: CityWallBuilt) -> None:
    move(state, event.cost, event.seat, None)
    take_piece(state, event.seat, "city_wall")
    vertex = state.topo.vertex_index[event.vertex]
    state.board.buildings[vertex].wall = True


def robber_moved(state: GameState, event: RobberMoved) -> None:
    """Put the Bandit on its new land Tile (ROB-04)."""
    state.board.robber_hex = state.topo.hex_index[event.to_hex]


def pirate_moved(state: GameState, event: PirateMoved) -> None:
    """Put the Corsair on its new sea Tile (SEA-16)."""
    state.board.pirate_hex = state.topo.hex_index[event.to_hex]


def longest_route_changed(state: GameState, event: LongestRouteChanged) -> None:
    """Replace the cached route lengths and holder with the event's result (LR-06)."""
    state.longest_route = LongestRoute(
        event.holder,
        [event.lengths[seat] for seat in range(len(state.players))],
    )


APPLY: dict[str, Callable[[GameState, Any], None]] = {
    "RoadBuilt": road_built,
    "SettlementBuilt": settlement_built,
    "CityBuilt": city_built,
    "CityWallBuilt": city_wall_built,
    "RobberMoved": robber_moved,
    "PirateMoved": pirate_moved,
    "LongestRouteChanged": longest_route_changed,
}
