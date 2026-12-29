"""Apply the events that put buildings and roads on the board."""

from collections.abc import Callable
from typing import Any

from hexgame.engine.apply.tools import move, return_piece, take_piece
from hexgame.engine.events import (
    CityBuilt,
    CityImproved,
    CityWallBuilt,
    CityWallRemoved,
    LongestRouteChanged,
    MetropolisAssigned,
    MetropolisTransferred,
    PirateActivated,
    PirateMoved,
    RoadBuilt,
    RobberActivated,
    RobberMoved,
    SettlementBuilt,
)
from hexgame.engine.state import Building, GameState, LongestRoute, Metropolis, RoutePiece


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


def city_wall_removed(state: GameState, event: CityWallRemoved) -> None:
    """Return the Rampart of a lost City to the supply (WAL-04)."""
    state.board.buildings[state.topo.vertex_index[event.vertex]].wall = False
    return_piece(state, event.seat, "city_wall")


def city_improved(state: GameState, event: CityImproved) -> None:
    move(state, event.cost, event.seat, None)
    state.players[event.seat].levels[event.track] = event.level


def metropolis_assigned(state: GameState, event: MetropolisAssigned) -> None:
    """Put a Capital on a City, or make it permanent where it stands (MET-02 and MET-03)."""
    vertex = state.topo.vertex_index[event.vertex]
    state.board.buildings[vertex].metropolis = event.track
    state.metropolises[event.track] = Metropolis(event.seat, vertex, event.permanent)


def metropolis_transferred(state: GameState, event: MetropolisTransferred) -> None:
    """Move a Capital to its new owner. The old City stays where it is (MET-03)."""
    state.board.buildings[state.topo.vertex_index[event.from_vertex]].metropolis = None
    vertex = state.topo.vertex_index[event.to_vertex]
    state.board.buildings[vertex].metropolis = event.track
    state.metropolises[event.track] = Metropolis(event.to_seat, vertex, event.permanent)


def robber_activated(state: GameState, event: RobberActivated) -> None:
    """The Bandit enters the board after the first attack (BAR-16)."""
    state.board.robber_hex = state.topo.hex_index[event.hex]


def pirate_activated(state: GameState, event: PirateActivated) -> None:
    """The Corsair enters the board after the first attack (BAR-16, SEA-18)."""
    state.board.pirate_hex = state.topo.hex_index[event.hex]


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
    "CityWallRemoved": city_wall_removed,
    "CityImproved": city_improved,
    "MetropolisAssigned": metropolis_assigned,
    "MetropolisTransferred": metropolis_transferred,
    "RobberActivated": robber_activated,
    "PirateActivated": pirate_activated,
    "RobberMoved": robber_moved,
    "PirateMoved": pirate_moved,
    "LongestRouteChanged": longest_route_changed,
}
