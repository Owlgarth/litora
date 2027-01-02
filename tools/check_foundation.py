"""Check the base of the engine: the shape of the maps, new boards, chance, saving and copying.

Usage: ./dev.sh proof foundation [--boards 60]
"""

import argparse
import json
import math
import sys
from collections import Counter
from collections.abc import Callable, Iterator
from dataclasses import fields, is_dataclass, replace
from typing import Any

from hexgame.engine import state as s
from hexgame.engine.constants import PIPS
from hexgame.engine.invariants import check_invariants

MAPS = ("the_bay", "four_corners", "three_large_islands", "long_shore")
#      hexes, vertices, edges, places for roads, for ships, vertices on land
SHAPES = {
    "the_bay": (117, 278, 394, 148, 258, 120),
    "four_corners": (99, 238, 336, 142, 202, 114),
    "three_large_islands": (96, 232, 327, 139, 190, 110),
    "long_shore": (170, 394, 563, 220, 371, 176),
}
SEATS = [s.SeatInfo("human"), s.SeatInfo("bot", "easy"), s.SeatInfo("bot", "easy"), s.SeatInfo("bot", "easy")]


def numbers(name: str) -> tuple[int, int, int]:
    return int(name.split(":")[1]), int(name.split(":")[2]), 0


def middle(q: float, r: float) -> tuple[float, float]:
    return math.sqrt(3) * (q + r / 2), 1.5 * r


def near(a: tuple[float, float], b: tuple[float, float], distance: float) -> bool:
    return abs(math.dist(a, b) - distance) < 1e-6


def shape(name: str) -> Iterator[str]:
    """Measure the map as a drawing (BRD-03) and compare it with the lists in the topology."""
    from hexgame.engine.scenario import load_scenario

    topo = load_scenario(name).topo
    got = (
        len(topo.hex_ids),
        len(topo.vertex_ids),
        len(topo.edge_ids),
        sum(topo.edge_is_land),
        sum(topo.edge_is_sea),
        sum(topo.vertex_is_land),
    )
    if got != SHAPES[name]:
        yield f"hexes, vertices, edges, road places, ship places, land vertices are {got} instead of {SHAPES[name]}"
    hexes = [middle(*numbers(h)[:2]) for h in topo.hex_ids]
    points = []
    for vertex in topo.vertex_ids:
        q, r, _ = numbers(vertex)
        x, y = middle(q, r)
        points.append((x, y - 1 if vertex.endswith("N") else y + 1))
    angles = {"N": -90, "NE": -30, "SE": 30, "S": 90, "SW": 150, "NW": 210}
    for h, (x, y) in enumerate(hexes):
        for corner, vertex in zip(angles, topo.hex_vertices[h], strict=True):
            turn = math.radians(angles[corner])
            if not near(points[vertex], (x + math.cos(turn), y + math.sin(turn)), 0):
                yield f"{topo.vertex_ids[vertex]} is not the {corner} corner of {topo.hex_ids[h]}"
        for k, edge in enumerate(topo.hex_edges[h]):
            if {topo.hex_vertices[h][k], topo.hex_vertices[h][(k + 1) % 6]} != set(topo.edge_vertices[edge]):
                yield f"{topo.edge_ids[edge]} is not side {k + 1} of {topo.hex_ids[h]}"
        around = {n for n, other in enumerate(hexes) if near((x, y), other, math.sqrt(3))}
        if around != set(topo.hex_neighbours[h]):
            yield f"the neighbours of {topo.hex_ids[h]} are wrong"
    for v in range(len(points)):
        if set(topo.vertex_hexes[v]) != {h for h in range(len(hexes)) if v in topo.hex_vertices[h]}:
            yield f"vertex_hexes of {topo.vertex_ids[v]} is wrong"
        edges = {e for e, ends in enumerate(topo.edge_vertices) if v in ends}
        if set(topo.vertex_edges[v]) != edges or len(edges) not in (2, 3):
            yield f"vertex_edges of {topo.vertex_ids[v]} is wrong"
        if set(topo.vertex_vertices[v]) != {w for e in edges for w in topo.edge_vertices[e]} - {v}:
            yield f"vertex_vertices of {topo.vertex_ids[v]} is wrong"
    for names, index in (
        (topo.hex_ids, topo.hex_index),
        (topo.vertex_ids, topo.vertex_index),
        (topo.edge_ids, topo.edge_index),
    ):
        if index != {name: i for i, name in enumerate(names)}:
            yield "an index does not fit its list of IDs"


def board(name: str, scenario: Any, number: int) -> Iterator[str]:
    """The rules for a new board: BRD-12, BRD-14, SEA-02 and SEA-34."""
    from hexgame.engine.new_game import new_game
    from hexgame.engine.rng import seed_from

    allowed = scenario.data["players"]
    seats = [s.SeatInfo("bot", "easy")] * allowed["max"]
    state, events = new_game(s.RulesConfig(), scenario, seats, seed_from(number))
    again, _ = new_game(s.RulesConfig(), scenario, seats, seed_from(number))
    if state != again:
        yield "the same seed gives two different games"
    yield from check_invariants(state)
    here, topo, data = state.board, state.topo, scenario.data
    if [event.type for event in events] != [
        "GameCreated",
        "BoardGenerated",
        "DecksShuffled",
        "SeatOrderSet",
        "PhaseStarted",
    ]:
        yield "the first events are wrong"
    if state.turn.phase != "SETUP_R1" or state.turn.active != state.first_seat or state.turn.number != 0:
        yield "the game does not begin with round 1 of the setup"
    for region in data["regions"]:
        inside = [h for h, island in enumerate(here.hex_island) if island in region["islands"]]
        terrain = Counter(here.hex_terrain[h] for h in inside)
        found = Counter(n for h in inside if (n := here.hex_number[h]) is not None)
        if terrain != Counter(region["terrain_pool"]) or found != Counter(region["number_pool"]):
            yield f"region {region['islands']} has the wrong terrain or numbers"
        if any(here.hex_discovered[h] != region["discovered"] for h in inside):
            yield f"region {region['islands']} is charted or uncharted by mistake"
        if region["discovered"]:
            yield from fair(state, inside)
    for h, value in enumerate(here.hex_number):
        if (value is None) != (here.hex_terrain[h] in ("sea", "desert")):
            yield f"{topo.hex_ids[h]} has a number that it should not have, or none"
        if value in (6, 8) and here.hex_terrain[h] == "gold":
            yield f"{topo.hex_ids[h]}: gold with {value}"
        for other in topo.hex_neighbours[h]:
            pair = {value, here.hex_number[other]}
            if value is not None and (len(pair) == 1 or pair in ({6, 8}, {2, 12})):
                yield f"{topo.hex_ids[h]} and {topo.hex_ids[other]} must not be neighbours: {sorted(map(str, pair))}"
    if Counter(harbor.type for harbor in here.harbors) != Counter(data["harbors"]["types"]):
        yield "the harbors are not the ones of the map"
    few, _ = new_game(s.RulesConfig(), scenario, seats[: allowed["min"]], seed_from(number))
    marked = [
        f"e:{at['q']}:{at['r']}:{at['side']}" for at in data["harbors"]["positions"] if at.get("min_players", 0) > 3
    ]
    places, fewer = ([topo.edge_ids[harbor.edge] for harbor in one.board.harbors] for one in (state, few))
    left_out = 1 if allowed["min"] == 3 else 0  # only the maps for 3 or 4 players leave one out
    if len(marked) != left_out or fewer != [place for place in places if place not in marked]:
        yield f"with {allowed['min']} players, not exactly the marked harbor is left out"
    general = Counter({"generic": left_out})
    if Counter(h.type for h in few.board.harbors) != Counter(data["harbors"]["types"]) - general:
        yield f"with {allowed['min']} players, there are not {left_out} general harbors less"
    yield from check_invariants(few)
    yield from one_ship_away(state)
    deserts = [topo.hex_ids[h] for h, kind in enumerate(here.hex_terrain) if kind == "desert"]
    if topo.hex_ids[here.robber_entry_hex] != min(deserts, key=lambda d: (numbers(d)[1], numbers(d)[0])):
        yield "the robber would start on the wrong desert (ROB-11)"


def one_ship_away(state: s.GameState) -> Iterator[str]:
    """SEA-41: a single ship reaches every foreign island from the home island."""
    here, topo = state.board, state.topo

    def islands(vertex: int) -> set[int | None]:
        return {here.hex_island[h] for h in topo.vertex_hexes[vertex] if topo.hex_is_land[h]}

    reached: set[int | None] = set()
    for edge, (one, other) in enumerate(topo.edge_vertices):
        if topo.edge_is_sea[edge] and not topo.edge_is_land[edge]:
            for start, end in ((one, other), (other, one)):
                if islands(start) & set(here.home_islands):
                    reached |= islands(end)
    if missing := {island for island in here.hex_island if island} - reached - set(here.home_islands):
        yield f"a single ship does not reach the islands {sorted(missing)}"


def boards(name: str, count: int) -> list[str]:
    from hexgame.engine.scenario import load_scenario

    scenario = load_scenario(name)
    return [f"seed {number}: {text}" for number in range(1, count + 1) for text in board(name, scenario, number)]


def fair(state: s.GameState, inside: list[int]) -> Iterator[str]:
    here, topo = state.board, state.topo
    pips = {h: PIPS[n] if (n := here.hex_number[h]) else 0 for h in inside}
    for vertex, around in enumerate(topo.vertex_hexes):
        if sum(pips.get(h, 0) for h in around) > 12:
            yield f"{topo.vertex_ids[vertex]} has more than 12 pips"
    for h in inside:
        same = [n for n in topo.hex_neighbours[h] if n in inside and here.hex_terrain[n] == here.hex_terrain[h]]
        if len(same) > 1:
            yield f"three {here.hex_terrain[h]} hexes touch each other at {topo.hex_ids[h]}"
    kinds = [here.hex_terrain[h] for h in inside]
    producing = [h for h in inside if here.hex_terrain[h] != "desert"]
    average = sum(pips.values()) / len(producing)
    for kind in {here.hex_terrain[h] for h in producing}:
        own = sum(pips[h] for h in inside if here.hex_terrain[h] == kind) / kinds.count(kind)
        if abs(own - average) > 0.35 * average + 1e-9:
            yield f"{kind} is too good or too bad: {own:.2f} pips on average instead of {average:.2f}"


def chance() -> Iterator[str]:
    from hexgame.engine.rng import GameRng, seed_from

    rng = GameRng(seed_from(1))
    first = [rng.draw("roll:marked", index, 6) for index in range(1, 13)]
    if first != [1, 4, 0, 3, 0, 0, 4, 4, 4, 2, 5, 4]:
        yield f"the first 12 draws of the stream roll:marked are {first}"
    if [rng.draw("roll:marked", index, 6) for index in range(12, 0, -1)] != first[::-1]:
        yield "a draw depends on the draws before it"
    if (order := rng.shuffled("deck:trade:1", list("abcdefgh"))) != list("bfgdehca"):
        yield f"the shuffled list is {''.join(order)}"
    many = Counter(rng.draw("steal", index, 7) for index in range(14_000))
    if set(many) != set(range(7)) or max(many.values()) > 2_200 or min(many.values()) < 1_800:
        yield f"the draws are not equally likely: {sorted(many.items())}"


def full_state() -> s.GameState:
    """A state in which nothing is empty, so that saving and copying cannot forget a field."""
    from hexgame.engine.new_game import new_game
    from hexgame.engine.rng import seed_from
    from hexgame.engine.scenario import load_scenario

    state, _ = new_game(s.RulesConfig(), load_scenario("the_bay"), SEATS, seed_from(3))
    here = state.board
    here.robber_hex, here.pirate_hex, here.merchant_hex, here.merchant_owner = 1, 2, 3, 1
    here.buildings[7] = s.Building(1, "city", True, "trade")
    here.knights[9] = s.Knight("k:1:1", 1, 2, True)
    here.routes[11] = s.RoutePiece(1, "ship")
    player = state.players[1]
    player.hand, player.defender_tokens = {"ore": 2}, 1
    player.progress_hand, player.vp_cards, player.island_bonuses = ["pc_trade_01"], ["pc_science_14"], [2]
    player.levels["trade"] = 4
    state.turn = s.TurnState(3, 1, "ACTION", s.Dice(3, 4, "ship"), ["k:1:1"], ["k:1:2"], [11], True, ["ore"], [2])
    state.metropolises["trade"] = s.Metropolis(1, 7, True)
    state.flow = [s.FlowStep("some.step", {"queue": [[1, 2]]})]
    state.pending = [s.Decision("d:1", "b:1", "give_cards", 2, {"count": 1}, 1, {"cards": {"ore": 1}})]
    state.trade_offers["t:1"] = s.TradeOffer("t:1", 1, {"ore": 1}, {"wool": 1}, [0, 2], "t:0", [0], [2])
    state.card_in_play, state.displaced_knight, state.winner = "pc_politics_01", s.Knight("k:2:1", 2, 1), 2
    state.counters = {"roll": 4}
    state.longest_route = s.LongestRoute(1, [0, 5, 0, 0])
    return state


def saving() -> Iterator[str]:
    from hexgame.engine.new_game import new_game
    from hexgame.engine.rng import seed_from
    from hexgame.engine.scenario import load_scenario
    from hexgame.engine.serialize import event_from_plain, event_to_plain, state_from_json, to_canonical_json

    state = full_state()
    data = to_canonical_json(state)
    back = state_from_json(data, state.topo)
    if back != state:
        for entry in fields(state):
            if getattr(back, entry.name) != getattr(state, entry.name):
                yield f"GameState.{entry.name} is different after saving and loading"
    if to_canonical_json(back) != data:
        yield "saving twice gives two different texts"
    if json.dumps(json.loads(data), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode() != data:
        yield "the JSON is not canonical: keys sorted, no spaces, UTF-8"
    if b"hex_neighbours" in data:
        yield "the topology must not be saved. It comes from the map"
    _, events = new_game(s.RulesConfig(), load_scenario("the_bay"), SEATS, seed_from(3))
    for event in events:
        if event_from_plain(json.loads(json.dumps(event_to_plain(event)))) != event:
            yield f"{event.type} is different after saving and loading"


def containers(value: Any, path: str) -> Iterator[tuple[str, int]]:
    """Every part of a state that could be changed, with its identity."""
    if is_dataclass(value) and not isinstance(value, type):
        if type(value).__dataclass_params__.frozen:  # type: ignore[attr-defined]
            return
        yield path, id(value)
        for entry in fields(value):
            yield from containers(getattr(value, entry.name), f"{path}.{entry.name}")
    elif isinstance(value, dict | list):
        yield path, id(value)
        for key, entry in value.items() if isinstance(value, dict) else enumerate(value):
            yield from containers(entry, f"{path}[{key}]")


# These parts never change after they were created, so a copy may share them.
SHARED = ("state.cards", "state.board.hex_island", "state.board.home_islands")
SHARED_INSIDE = (".payload", ".answer", ".data", ".give", ".receive", ".to")


def copying() -> Iterator[str]:
    from hexgame.engine.clone import clone

    state = full_state()
    copy = clone(state)
    if copy != state:
        yield "the copy is not equal"
    if copy.topo is not state.topo:
        yield "the topology must be shared, not copied"
    old = dict(containers(state, "state"))
    for path, identity in containers(copy, "state"):
        inside = any(part in path for part in SHARED_INSIDE)
        if old[path] == identity and not path.startswith(SHARED) and not inside:
            yield f"{path} is the same object in the copy. A change in the copy would change the original"
    if clone(replace(state, displaced_knight=None)).displaced_knight is not None:
        yield "the copy invents a knight"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--boards", type=int, default=60)
    args = parser.parse_args()
    checks: list[tuple[str, Callable[[], list[str]]]] = [("chance", lambda: list(chance()))]
    checks += [(f"shape of {name}", lambda name=name: list(shape(name))) for name in MAPS]
    checks += [(f"{args.boards} boards of {name}", lambda name=name: boards(name, args.boards)) for name in MAPS]
    checks += [("saving and loading", lambda: list(saving())), ("copying a state", lambda: list(copying()))]
    wrong = later = 0
    for title, check in checks:
        try:
            problems = check()
        except ModuleNotFoundError as problem:
            later += 1
            print(f"later  {title}: {problem.name} does not exist yet")
            continue
        except Exception as problem:
            problems = [f"{type(problem).__name__}: {problem}"]
        wrong += bool(problems)
        print(f"{'WRONG' if problems else 'ok   '}  {title}")
        for text in problems[:5]:
            print(f"         {text}")
        if len(problems) > 5:
            print(f"         and {len(problems) - 5} more")
    right = len(checks) - wrong - later
    print(f"foundation: {right} of {len(checks)} checks correct" + (f", {later} come later" if later else ""))
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
