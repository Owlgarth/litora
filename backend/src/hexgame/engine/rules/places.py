"""Questions about Crossings and Paths."""

from hexgame.engine.context import Problem, refuse
from hexgame.engine.state import GameState
from hexgame.engine.words import ErrorCode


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
