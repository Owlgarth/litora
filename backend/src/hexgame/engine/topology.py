"""The shape of a map (BRD-01 to BRD-06)."""

from collections.abc import Iterable
from dataclasses import replace

from hexgame.engine.state import Harbor, Topology
from hexgame.engine.words import HarborType

DIRECTIONS = ((1, 0), (1, -1), (0, -1), (-1, 0), (-1, 1), (0, 1))


def corners(q: int, r: int) -> list[tuple[int, int, str]]:
    return [
        (q, r, "N"),
        (q + 1, r - 1, "S"),
        (q, r + 1, "N"),
        (q, r, "S"),
        (q - 1, r + 1, "N"),
        (q, r - 1, "S"),
    ]


def sides(q: int, r: int) -> list[tuple[int, int, str]]:
    return [
        (q, r, "NE"),
        (q + 1, r, "W"),
        (q, r + 1, "NW"),
        (q - 1, r + 1, "NE"),
        (q, r, "W"),
        (q, r, "NW"),
    ]


def ends(q: int, r: int, side: str) -> list[tuple[int, int, str]]:
    if side == "NE":
        return [(q, r, "N"), (q + 1, r - 1, "S")]
    if side == "NW":
        return [(q, r - 1, "S"), (q, r, "N")]
    return [(q, r - 1, "S"), (q - 1, r + 1, "N")]


def build_topology(land: Iterable[tuple[int, int]], sea: Iterable[tuple[int, int]]) -> Topology:
    land = set(land)
    hexes = sorted(land | set(sea))
    vertices = sorted({corner for h in hexes for corner in corners(*h)})
    edges = sorted({side for h in hexes for side in sides(*h)})
    hi = {h: i for i, h in enumerate(hexes)}
    vi = {v: i for i, v in enumerate(vertices)}
    ei = {e: i for i, e in enumerate(edges)}
    hex_vertices = tuple(tuple(vi[c] for c in corners(*h)) for h in hexes)
    hex_edges = tuple(tuple(ei[s] for s in sides(*h)) for h in hexes)
    vertex_hexes: list[list[int]] = [[] for _ in vertices]
    edge_hexes: list[list[int]] = [[] for _ in edges]
    for h in range(len(hexes)):
        for v in hex_vertices[h]:
            vertex_hexes[v].append(h)
        for e in hex_edges[h]:
            edge_hexes[e].append(h)
    pairs = [(vi[a], vi[b]) for a, b in (ends(*e) for e in edges)]
    vertex_edges: list[list[int]] = [[] for _ in vertices]
    vertex_vertices: list[list[int]] = [[] for _ in vertices]
    for e, (a, b) in enumerate(pairs):
        vertex_edges[a].append(e)
        vertex_edges[b].append(e)
        vertex_vertices[a].append(b)
        vertex_vertices[b].append(a)
    is_land = tuple(h in land for h in hexes)
    hex_ids = tuple(f"h:{q}:{r}" for q, r in hexes)
    vertex_ids = tuple(f"v:{q}:{r}:{s}" for q, r, s in vertices)
    edge_ids = tuple(f"e:{q}:{r}:{s}" for q, r, s in edges)
    return Topology(
        hex_ids=hex_ids,
        vertex_ids=vertex_ids,
        edge_ids=edge_ids,
        hex_index={x: i for i, x in enumerate(hex_ids)},
        vertex_index={x: i for i, x in enumerate(vertex_ids)},
        edge_index={x: i for i, x in enumerate(edge_ids)},
        hex_neighbours=tuple(tuple(hi[q + a, r + b] for a, b in DIRECTIONS if (q + a, r + b) in hi) for q, r in hexes),
        hex_vertices=hex_vertices,
        hex_edges=hex_edges,
        vertex_hexes=tuple(map(tuple, vertex_hexes)),
        vertex_vertices=tuple(tuple(sorted(x)) for x in vertex_vertices),
        vertex_edges=tuple(map(tuple, vertex_edges)),
        edge_vertices=tuple(pairs),
        edge_hexes=tuple(map(tuple, edge_hexes)),
        hex_is_land=is_land,
        vertex_is_land=tuple(any(is_land[h] for h in x) for x in vertex_hexes),
        edge_is_land=tuple(any(is_land[h] for h in x) for x in edge_hexes),
        edge_is_sea=tuple(len(x) == 2 and not all(is_land[h] for h in x) for x in edge_hexes),
        vertex_harbor=(None,) * len(vertices),
    )


def with_harbors(topo: Topology, harbors: list[Harbor]) -> Topology:
    """The same map, with the harbor type at every Crossing (BRD-06)."""
    # Both ends of a harbor's Path give access to it, so both carry its type.
    vertex_harbor: list[HarborType | None] = [None] * len(topo.vertex_ids)
    for harbor in harbors:
        for vertex in topo.edge_vertices[harbor.edge]:
            if vertex_harbor[vertex] is None:  # a Crossing of two harbors keeps the first
                vertex_harbor[vertex] = harbor.type
    return replace(topo, vertex_harbor=tuple(vertex_harbor))
