"""Compute victory points and the Great Road from the current state."""

from functools import cache

from hexgame.engine.constants import (
    LONGEST_ROUTE_MINIMUM,
    VP_CARDS,
    VP_CITY,
    VP_LONGEST_ROUTE,
    VP_MERCHANT,
    VP_METROPOLIS,
    VP_SETTLEMENT,
)
from hexgame.engine.context import Context, Rules
from hexgame.engine.events import GameWon, LongestRouteChanged
from hexgame.engine.queries import other_end, own_building, routes_at, taken_by_opponent
from hexgame.engine.state import GameState
from hexgame.engine.words import RouteKind


def route_length(state: GameState, seat: int) -> int:
    """Return the longest line of the seat's roads and ships (LR-01)."""

    @cache
    def longest_from(vertex: int, used: frozenset[int], arrived_by: RouteKind | None) -> int:
        # rule: LR-02. An opponent's piece ends a line, but a line may begin at that Crossing.
        if used and taken_by_opponent(state, seat, vertex):
            return 0
        best = 0
        for edge, kind in routes_at(state, seat, vertex):
            if edge in used:
                continue
            # rule: LR-03 and SEA-07. Only the seat's own building joins a road to a ship.
            if arrived_by is not None and kind != arrived_by and not own_building(state, seat, vertex):
                continue
            rest = longest_from(other_end(state, edge, vertex), used | {edge}, kind)
            best = max(best, 1 + rest)
        return best

    # rule: LR-01. Every Crossing with an own Path is a possible start; Paths, not Crossings, cannot repeat.
    starts = (vertex for vertex in range(len(state.topo.vertex_ids)) if any(routes_at(state, seat, vertex)))
    return max((longest_from(vertex, frozenset(), None) for vertex in starts), default=0)


def route_holder(holder: int | None, lengths: list[int]) -> int | None:
    """Choose the Great Road holder according to LR-05."""
    longest = max(lengths, default=0)
    # rule: LR-04. A route below the minimum cannot hold the Great Road.
    if longest < LONGEST_ROUTE_MINIMUM:
        return None
    # rule: LR-05. The current holder keeps ties, but not a longer route belonging to somebody else.
    if holder is not None and lengths[holder] == longest:
        return holder
    leaders = [seat for seat, length in enumerate(lengths) if length == longest]
    return leaders[0] if len(leaders) == 1 else None


_ROUTE_CHANGING_EVENTS = {
    "SetupPiecePlaced",
    "RoadBuilt",
    "ShipBuilt",
    "ShipMoved",
    "RouteRemoved",
    "SettlementBuilt",
    "KnightRecruited",
    "KnightMoved",
    "KnightDisplaced",
    "KnightPlaced",
    "KnightRemoved",
}


def update_longest_route(ctx: Context) -> None:
    """Recalculate all route lengths after a rule that can change one (LR-06)."""
    if not any(event.type in _ROUTE_CHANGING_EVENTS for event in ctx.events):
        return
    state = ctx.state
    lengths = [route_length(state, seat) for seat in range(len(state.players))]
    if lengths == state.longest_route.lengths:
        return
    previous = state.longest_route.holder
    holder = route_holder(previous, lengths)
    # rule: LR-06. One event carries the complete new position, including unchanged lengths.
    ctx.emit(
        LongestRouteChanged(
            holder,
            previous,
            {seat: length for seat, length in enumerate(lengths)},
        )
    )


def vp_breakdown(state: GameState, seat: int) -> dict[str, int]:
    """Return every VP source separately; no points are stored in the state."""
    player = state.players[seat]
    buildings = [building for building in state.board.buildings.values() if building.owner == seat]
    # rule: VP-01 and BAR-12. A laid-down City has kind "settlement" and scores as one.
    settlements = sum(building.kind == "settlement" for building in buildings) * VP_SETTLEMENT
    cities = sum(building.kind == "city" for building in buildings) * VP_CITY
    metropolises = sum(metropolis.owner == seat for metropolis in state.metropolises.values()) * VP_METROPOLIS
    longest_route = (state.longest_route.holder == seat) * VP_LONGEST_ROUTE
    merchant = (state.board.merchant_owner == seat) * VP_MERCHANT
    defender_tokens = player.defender_tokens
    island_bonuses = len(player.island_bonuses) * state.config.island_bonus_vp
    vp_cards = sum(state.cards[card_id] in VP_CARDS for card_id in player.vp_cards)
    return {
        "settlements": settlements,
        "cities": cities,
        "metropolises": metropolises,
        "longest_route": longest_route,
        "merchant": merchant,
        "defender_tokens": defender_tokens,
        "island_bonuses": island_bonuses,
        "vp_cards": vp_cards,
    }


def compute_vp(state: GameState, seat: int) -> int:
    """Derive a seat's points from the state every time (VP-02)."""
    return sum(vp_breakdown(state, seat).values())


def check_victory(ctx: Context) -> None:
    """End the game when the active player reaches the target (VP-10 and VP-11)."""
    state = ctx.state
    if state.turn.number == 0 or state.turn.phase == "GAME_OVER":
        return
    seat = state.turn.active
    points = {other: compute_vp(state, other) for other in range(len(state.players))}
    # rule: VP-11
    if points[seat] >= state.config.vp_target:
        ctx.emit(GameWon(seat, "victory", points))


RULES = Rules(after_change=(update_longest_route, check_victory))
