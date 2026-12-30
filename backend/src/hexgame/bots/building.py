"""Where to build next: the way to good places, and the roads and ships that lead there."""

from collections import deque
from dataclasses import dataclass

from hexgame.bots.values import Position, can_settle, ends_of, hexes_at, neighbours, spot_value
from hexgame.engine.words import RouteKind

MAX_STEPS = 4
NEW_ISLAND = 4.0  # the first village on another island gives a point


@dataclass(frozen=True, slots=True)
class Way:
    steps: int  # how many new roads or ships
    first: str  # the edge of the first one, empty if none is needed


@dataclass(frozen=True, slots=True)
class Target:
    value: float
    kind: RouteKind
    first: str


def _taken_by_other(game: Position, vertex: str) -> bool:
    return any(pieces.get(vertex, game.seat) != game.seat for pieces in (game.buildings, game.knights))


def _free_edges(game: Position, vertex: str, kind: RouteKind) -> list[str]:
    """Free edges at a crossing where this kind can be built. No ships next to the pirate."""
    topo, pirate = game.topo, game.view["board"]["pirate"]
    fits = topo.edge_is_land if kind == "road" else topo.edge_is_sea
    blocked = topo.hex_edges[topo.hex_index[pirate]] if pirate is not None and kind == "ship" else ()
    return [
        topo.edge_ids[edge]
        for edge in topo.vertex_edges[topo.vertex_index[vertex]]
        if fits[edge] and edge not in blocked and topo.edge_ids[edge] not in game.routes
    ]


def ways(game: Position, kind: RouteKind) -> dict[str, Way]:
    """Every crossing that I can reach with at most 4 new pieces of one kind, by the shortest way."""
    starts = set(game.my_buildings)
    for edge, (owner, piece) in game.routes.items():
        if owner == game.seat and piece == kind:
            starts.update(ends_of(game.topo, edge))
    found = {vertex: Way(0, "") for vertex in sorted(starts)}
    queue = deque(found)
    while queue:
        vertex = queue.popleft()
        way = found[vertex]
        # A piece of somebody else can be the end of a way, but the way cannot go on there.
        if way.steps == MAX_STEPS or _taken_by_other(game, vertex):
            continue
        for edge in _free_edges(game, vertex, kind):
            far = next(end for end in ends_of(game.topo, edge) if end != vertex)
            if far not in found:
                found[far] = Way(way.steps + 1, way.first or edge)
                queue.append(far)
    return found


def islands_at(game: Position, vertex: str) -> set[int]:
    islands = {game.hexes[hex]["island"] for hex in hexes_at(game.topo, vertex)}
    return {island for island in islands if island is not None}


def _on_new_island(game: Position, vertex: str, mine: set[int]) -> bool:
    return not islands_at(game, vertex) & mine


def targets(game: Position) -> list[Target]:
    """Good places for a village that still need at least one road or ship, the best one first."""
    mine = set(game.view["players"][game.seat]["island_bonuses"])
    mine.update(island for vertex in game.my_buildings for island in islands_at(game, vertex))
    kinds: tuple[RouteKind, ...] = ("road", "ship")
    found = []
    for kind in kinds:
        for vertex, way in ways(game, kind).items():
            if way.steps and can_settle(game, vertex):
                value = spot_value(game, vertex) + (NEW_ISLAND if _on_new_island(game, vertex, mine) else 0)
                found.append(Target(value / (way.steps + 1), kind, way.first))
    return sorted(found, key=lambda target: -target.value)


def best_route(game: Position, edges: dict[RouteKind, list[str]]) -> tuple[RouteKind, str]:
    """The first piece on the way to the best target. There has to be at least one edge."""
    for target in targets(game):
        if target.first in edges.get(target.kind, []):
            return target.kind, target.first
    return next((kind, places[0]) for kind, places in edges.items() if places)


def setup_road(game: Position, edges: dict[RouteKind, list[str]]) -> tuple[RouteKind, str]:
    """The first road or ship that leads to the best place for the next village."""

    def value(choice: tuple[RouteKind, str]) -> float:
        _, edge = choice
        best = 0.0
        for far in ends_of(game.topo, edge):
            if far in game.buildings:
                continue
            for vertex in neighbours(game.topo, far):
                if can_settle(game, vertex):
                    best = max(best, spot_value(game, vertex))
        return best

    return max(((kind, edge) for kind, places in edges.items() for edge in places), key=value)


def route_length(game: Position, extra: tuple[str, RouteKind] | None = None) -> int:
    """The length of my longest route (LR-01 to LR-03), perhaps with one more road or ship."""
    mine: dict[str, RouteKind] = {edge: kind for edge, (owner, kind) in game.routes.items() if owner == game.seat}
    if extra:
        mine[extra[0]] = extra[1]
    at: dict[str, list[tuple[str, str]]] = {}  # crossing -> my edges there, and their other ends
    for edge in mine:
        one, two = ends_of(game.topo, edge)
        at.setdefault(one, []).append((edge, two))
        at.setdefault(two, []).append((edge, one))
    used: set[str] = set()

    def longest_from(vertex: str, arrived_by: RouteKind | None) -> int:
        if arrived_by and _taken_by_other(game, vertex):
            return 0
        may_change = arrived_by is None or game.buildings.get(vertex) == game.seat
        best = 0
        for edge, far in at[vertex]:
            if edge not in used and (may_change or mine[edge] == arrived_by):
                used.add(edge)
                best = max(best, 1 + longest_from(far, mine[edge]))
                used.remove(edge)
        return best

    return max((longest_from(vertex, None) for vertex in at), default=0)
