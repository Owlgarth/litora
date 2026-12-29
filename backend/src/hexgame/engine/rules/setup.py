"""The two rounds of placing the first buildings and their roads or ships."""

from functools import partial
from typing import Any, cast

from hexgame.engine.constants import CARD_TYPES, SETTLEMENT_GETS
from hexgame.engine.context import Answers, Context, Problem, Rules, require
from hexgame.engine.events import PhaseStarted, SetupPiecePlaced, StartingResourcesGranted, TurnStarted
from hexgame.engine.queries import allowed, is_free, routes_at, turn_order
from hexgame.engine.rules.places import distance_problem, edge_of, vertex_of
from hexgame.engine.rules.sea import discover
from hexgame.engine.state import GameState
from hexgame.engine.words import BuildingKind, Cards, ErrorCode, Json, PieceKind


def _problem(rule: str) -> Problem:
    return Problem(ErrorCode.ILLEGAL_PLACEMENT, rule)


def _supply_problem(state: GameState, seat: int, piece: PieceKind) -> Problem | None:
    if state.players[seat].supply[piece] <= 0:
        # rule: CMP-40. A piece cannot be placed when its supply is empty.
        return Problem(ErrorCode.NO_PIECES_LEFT, "CMP-40")
    return None


def open_vertex(state: GameState, seat: int) -> int | None:
    """The building of this round which still needs its own road or ship."""
    if state.turn.phase == "SETUP_R1":
        kind: BuildingKind = "settlement"
    elif state.turn.phase == "SETUP_R2":
        kind = "city"
    else:
        return None
    for vertex in sorted(state.board.buildings):
        building = state.board.buildings[vertex]
        if building.owner != seat or building.kind != kind or building.laid_down:
            continue
        if not any(routes_at(state, seat, vertex)):
            return vertex
    return None


def building_problem(state: GameState, vertex: int) -> Problem | None:
    """The setup Crossing rules, in their required order."""
    if not is_free(state, vertex):
        # rule: SET-05. A Crossing holds at most one building or knight.
        return _problem("SET-05")
    home = state.board.home_islands
    if not state.topo.vertex_is_land[vertex] or not any(
        state.board.hex_island[hex] in home for hex in state.topo.vertex_hexes[vertex]
    ):
        # rule: SET-05. Setup buildings belong to a home island.
        return _problem("SET-05")
    return distance_problem(state, vertex)


def route_problem(state: GameState, seat: int, edge: int, piece: object) -> Problem | None:
    """The road or ship of the current setup step (SET-06, SEA-21)."""
    if not isinstance(piece, str) or piece not in ("road", "ship"):
        return Problem(ErrorCode.INVALID_PARAMS)
    supply_problem = _supply_problem(state, seat, cast(PieceKind, piece))
    if supply_problem is not None:
        return supply_problem
    open_at = open_vertex(state, seat)
    if open_at is None or open_at not in state.topo.edge_vertices[edge]:
        # rule: SET-06. The piece must touch the building placed in this step.
        return _problem("SET-06")
    if edge in state.board.routes:
        return _problem("SET-06")
    # rule: SEA-03 and SEA-21. A ship needs the sea beside it, a road needs land.
    if not (state.topo.edge_is_land if piece == "road" else state.topo.edge_is_sea)[edge]:
        return _problem("SET-06")
    return None


def _route_check(state: GameState, seat: int, piece: str, edge: int) -> Problem | None:
    return route_problem(state, seat, edge, piece)


def _building_command_problem(state: GameState, seat: int, vertex: int) -> Problem | None:
    if open_vertex(state, seat) is not None:
        # rule: SET-06. A building without its road or ship must be completed first.
        return _problem("SET-06")
    return building_problem(state, vertex)


def _starting_resources(state: GameState, vertex: int) -> Cards:
    """The available starting cards around a round-2 City (SET-07)."""
    wanted: Cards = {}
    for hex in state.topo.vertex_hexes[vertex]:
        # rule: SET-07. A setup City uses settlement yields, never commodities.
        for card, count in SETTLEMENT_GETS.get(state.board.hex_terrain[hex], {}).items():
            wanted[card] = wanted.get(card, 0) + count
    granted: Cards = {}
    for card in CARD_TYPES:
        count = min(wanted.get(card, 0), state.bank.get(card, 0))
        if count:
            granted[card] = count
    return granted


def _place_building(ctx: Context, seat: int, command: Any, kind: BuildingKind) -> None:
    vertex = vertex_of(ctx.state, command.vertex)
    require(_supply_problem(ctx.state, seat, kind))
    require(_building_command_problem(ctx.state, seat, vertex))
    ctx.emit(SetupPiecePlaced(seat, kind, ctx.state.topo.vertex_ids[vertex]))
    if kind == "city":
        cards = _starting_resources(ctx.state, vertex)
        if cards:
            ctx.emit(StartingResourcesGranted(seat, cards))


def place_setup_settlement(ctx: Context, seat: int, command: Any) -> None:
    _place_building(ctx, seat, command, "settlement")


def place_setup_city(ctx: Context, seat: int, command: Any) -> None:
    _place_building(ctx, seat, command, "city")


def place_setup_route(ctx: Context, seat: int, command: Any) -> None:
    edge = edge_of(ctx.state, command.edge)
    piece = command.piece
    require(route_problem(ctx.state, seat, edge, piece))
    ctx.emit(SetupPiecePlaced(seat, cast(PieceKind, piece), ctx.state.topo.edge_ids[edge]))
    # The last step put on the stack runs first: a choice of gold comes before the next player.
    ctx.then("setup.next", seat=seat)
    discover(ctx, seat, edge)


def setup_next(ctx: Context, data: Json, answers: Answers) -> None:
    """Advance the setup order, or start the first real turn."""
    state = ctx.state
    seat = cast(int, data["seat"])
    order = turn_order(state, state.first_seat)
    if state.turn.phase == "SETUP_R1":
        # rule: SET-03. Round 1 follows seat order from first_seat.
        if seat == order[-1]:
            # rule: SET-04. The last player of round 1 also begins round 2.
            ctx.emit(PhaseStarted("SETUP_R2", seat))
        else:
            ctx.emit(PhaseStarted("SETUP_R1", order[order.index(seat) + 1]))
        return
    if state.turn.phase == "SETUP_R2":
        if seat == state.first_seat:
            # rule: SET-09. Round 2 ends with the first player's first turn.
            ctx.emit(TurnStarted(1, state.first_seat))
        else:
            # rule: SET-04. Round 2 runs backwards.
            reverse = list(reversed(order))
            ctx.emit(PhaseStarted("SETUP_R2", reverse[reverse.index(seat) + 1]))
        return
    raise ValueError(f"setup.next in phase {state.turn.phase}")


def legal(state: GameState, seat: int) -> Json:
    if seat != state.turn.active or state.turn.phase not in ("SETUP_R1", "SETUP_R2"):
        return {}
    if open_vertex(state, seat) is not None:
        edges = {
            piece: allowed(state.topo.edge_ids, partial(_route_check, state, seat, piece)) for piece in ("road", "ship")
        }
        return {"setup": {"edges": edges}} if any(edges.values()) else {}
    kind: PieceKind = "settlement" if state.turn.phase == "SETUP_R1" else "city"
    if state.players[seat].supply[kind] <= 0:
        return {}
    vertices = allowed(state.topo.vertex_ids, lambda vertex: _building_command_problem(state, seat, vertex))
    if not vertices:
        return {}
    return {"setup": {"vertices": vertices}}


RULES = Rules(
    commands={
        "place_setup_settlement": (("SETUP_R1",), place_setup_settlement),
        "place_setup_city": (("SETUP_R2",), place_setup_city),
        "place_setup_route": (("SETUP_R1", "SETUP_R2"), place_setup_route),
    },
    steps={"setup.next": setup_next},
    legal=legal,
)
