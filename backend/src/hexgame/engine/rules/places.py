"""Questions about Crossings and Paths."""

from hexgame.engine.context import Problem, refuse
from hexgame.engine.queries import has
from hexgame.engine.state import GameState
from hexgame.engine.words import Cards, ErrorCode, PieceKind


def vertex_of(state: GameState, name: object) -> int:
    """Find a Crossing index, refusing names outside the topology."""
    if not isinstance(name, str) or name not in state.topo.vertex_index:
        refuse(ErrorCode.INVALID_PARAMS)
    return state.topo.vertex_index[name]


def edge_of(state: GameState, name: object) -> int:
    """Find a Path index, refusing names outside the topology."""
    if not isinstance(name, str) or name not in state.topo.edge_index:
        refuse(ErrorCode.INVALID_PARAMS)
    return state.topo.edge_index[name]


def distance_problem(state: GameState, vertex: int) -> Problem | None:
    # rule: BLD-10. Only buildings matter; knights do not interrupt the distance rule.
    if any(near in state.board.buildings for near in state.topo.vertex_vertices[vertex]):
        return Problem(ErrorCode.ILLEGAL_PLACEMENT, "BLD-10")
    return None


def cost_problem(state: GameState, seat: int, cost: Cards) -> Problem | None:
    """Whether the seat can pay the whole cost to the bank (BLD-02)."""
    if not has(state.players[seat].hand, cost):
        return Problem(ErrorCode.INSUFFICIENT_RESOURCES, "BLD-02")
    return None


def supply_problem(state: GameState, seat: int, kind: PieceKind) -> Problem | None:
    """Whether the seat still has a piece in its supply (CMP-40)."""
    if state.players[seat].supply[kind] <= 0:
        return Problem(ErrorCode.NO_PIECES_LEFT, "CMP-40")
    return None
