"""Build roads, settlements, cities and city walls (BLD-10 to BLD-15)."""

from typing import Any

from hexgame.engine.constants import COST_CITY, COST_CITY_WALL, COST_ROAD, COST_SETTLEMENT, SUPPLY
from hexgame.engine.context import Context, Problem, Rules, require
from hexgame.engine.events import CityBuilt, CityWallBuilt, IslandBonusAwarded, RoadBuilt, SettlementBuilt
from hexgame.engine.queries import allowed, is_free, own_building, routes_at, taken_by_opponent
from hexgame.engine.rules.places import cost_problem, distance_problem, edge_of, supply_problem, vertex_of
from hexgame.engine.rules.sea import discover
from hexgame.engine.state import GameState
from hexgame.engine.words import Cards, ErrorCode, Json


def _problem(rule: str, code: ErrorCode = ErrorCode.ILLEGAL_PLACEMENT) -> Problem:
    return Problem(code, rule)


def _laid_down_cities(state: GameState, seat: int) -> list[int]:
    return [
        vertex for vertex, building in state.board.buildings.items() if building.owner == seat and building.laid_down
    ]


def _wall_supply_problem(state: GameState, seat: int) -> Problem | None:
    walls = sum(building.wall for building in state.board.buildings.values() if building.owner == seat)
    # rule: WAL-02. Three Ramparts are the limit, even when the supply is empty.
    if walls >= SUPPLY["city_wall"]:
        return Problem(ErrorCode.LIMIT_REACHED, "WAL-02")
    return supply_problem(state, seat, "city_wall")


def road_problem(state: GameState, seat: int, edge: int) -> Problem | None:
    """Check supply and the Path rules for a new road (BLD-12)."""
    if problem := supply_problem(state, seat, "road"):
        return problem
    if edge in state.board.routes or not state.topo.edge_is_land[edge]:
        return _problem("BLD-12")
    for vertex in state.topo.edge_vertices[edge]:
        if own_building(state, seat, vertex):
            return None
        # rule: BLD-12 and KN-40. An opponent's piece blocks this Crossing, not the Path.
        if taken_by_opponent(state, seat, vertex):
            continue
        # rule: BLD-12 and SEA-07. Only another road, never a ship alone, continues a road.
        if any(kind == "road" for _, kind in routes_at(state, seat, vertex)):
            return None
    return _problem("BLD-12")


def settlement_problem(state: GameState, seat: int, vertex: int) -> Problem | None:
    """Check supply and the Crossing rules for a new settlement (BLD-10 and BLD-11)."""
    if problem := supply_problem(state, seat, "settlement"):
        return problem
    # rule: BLD-11 and KN-41. A building or a knight of anybody owns the Crossing.
    if not is_free(state, vertex) or not state.topo.vertex_is_land[vertex]:
        return _problem("BLD-11")
    if problem := distance_problem(state, vertex):
        return problem
    if not any(routes_at(state, seat, vertex)):
        # rule: BLD-11. A road or a ship must end at the Crossing.
        return _problem("BLD-11")
    return None


def city_problem(state: GameState, seat: int, vertex: int) -> Problem | None:
    """Check supply and the upgrade rules for a City (BLD-13 and BAR-12)."""
    laid_down = _laid_down_cities(state, seat)
    if not laid_down and (problem := supply_problem(state, seat, "city")):
        return problem
    building = state.board.buildings.get(vertex)
    # rule: BLD-13 and BAR-12. Laid-down Cities must be upgraded before other settlements.
    if building is None or building.owner != seat or building.kind != "settlement":
        return _problem("BLD-13")
    if laid_down and not building.laid_down:
        return _problem("BLD-13")
    return None


def wall_problem(state: GameState, seat: int, vertex: int) -> Problem | None:
    """Check supply and the Rampart rules for a new city wall (WAL-01 and WAL-02)."""
    if problem := _wall_supply_problem(state, seat):
        return problem
    building = state.board.buildings.get(vertex)
    # rule: WAL-01. Only an own City can hold a Rampart.
    if building is None or building.owner != seat or building.kind != "city" or building.laid_down:
        return _problem("WAL-01")
    # rule: WAL-02. A City can hold only one Rampart.
    if building.wall:
        return _problem("WAL-02")
    return None


def upgrade(ctx: Context, seat: int, name: Any, cost: Cards) -> None:
    """Upgrade one settlement, also used by cards with a lower price."""
    vertex = vertex_of(ctx.state, name)
    require(city_problem(ctx.state, seat, vertex))
    require(cost_problem(ctx.state, seat, cost))
    was_laid_down = ctx.state.board.buildings[vertex].laid_down
    ctx.emit(CityBuilt(seat, ctx.state.topo.vertex_ids[vertex], cost, was_laid_down))


def build_road(ctx: Context, seat: int, command: Any) -> None:
    edge = edge_of(ctx.state, command.edge)
    require(road_problem(ctx.state, seat, edge))
    require(cost_problem(ctx.state, seat, COST_ROAD))
    ctx.emit(RoadBuilt(seat, ctx.state.topo.edge_ids[edge], COST_ROAD))
    discover(ctx, seat, edge)


def build_settlement(ctx: Context, seat: int, command: Any) -> None:
    vertex = vertex_of(ctx.state, command.vertex)
    require(settlement_problem(ctx.state, seat, vertex))
    require(cost_problem(ctx.state, seat, COST_SETTLEMENT))
    ctx.emit(SettlementBuilt(seat, ctx.state.topo.vertex_ids[vertex], COST_SETTLEMENT))
    board = ctx.state.board
    islands = {board.hex_island[hex] for hex in ctx.state.topo.vertex_hexes[vertex]}
    for island in sorted(island for island in islands if island is not None):
        # rule: SEA-22. Only the first Village of a player on each foreign island brings a Mark.
        if island not in board.home_islands and island not in ctx.state.players[seat].island_bonuses:
            ctx.emit(IslandBonusAwarded(seat, island))


def build_city(ctx: Context, seat: int, command: Any) -> None:
    upgrade(ctx, seat, command.vertex, COST_CITY)


def build_city_wall(ctx: Context, seat: int, command: Any) -> None:
    vertex = vertex_of(ctx.state, command.vertex)
    require(wall_problem(ctx.state, seat, vertex))
    require(cost_problem(ctx.state, seat, COST_CITY_WALL))
    ctx.emit(CityWallBuilt(seat, ctx.state.topo.vertex_ids[vertex], COST_CITY_WALL))


def legal(state: GameState, seat: int) -> Json:
    if seat != state.turn.active or state.turn.phase != "ACTION":
        return {}
    return {
        "build": {
            "road": {
                "affordable": cost_problem(state, seat, COST_ROAD) is None,
                "edges": allowed(state.topo.edge_ids, lambda edge: road_problem(state, seat, edge)),
            },
            "settlement": {
                "affordable": cost_problem(state, seat, COST_SETTLEMENT) is None,
                "vertices": allowed(state.topo.vertex_ids, lambda vertex: settlement_problem(state, seat, vertex)),
            },
            "city": {
                "affordable": cost_problem(state, seat, COST_CITY) is None,
                "vertices": allowed(state.topo.vertex_ids, lambda vertex: city_problem(state, seat, vertex)),
            },
            "city_wall": {
                "affordable": cost_problem(state, seat, COST_CITY_WALL) is None,
                "vertices": allowed(state.topo.vertex_ids, lambda vertex: wall_problem(state, seat, vertex)),
            },
        }
    }


RULES = Rules(
    commands={
        "build_road": (("ACTION",), build_road),
        "build_settlement": (("ACTION",), build_settlement),
        "build_city": (("ACTION",), build_city),
        "build_city_wall": (("ACTION",), build_city_wall),
    },
    legal=legal,
)
