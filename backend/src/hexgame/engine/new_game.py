"""Create a new game and generate its repeatable, fair board (BRD-22)."""

import logging
from dataclasses import asdict, dataclass
from typing import cast

from hexgame.engine.apply import apply_event
from hexgame.engine.constants import PIPS, SUPPLY, TRACKS, card_ids, cards_in_game
from hexgame.engine.events import BoardGenerated, DecksShuffled, Event, GameCreated, PhaseStarted, SeatOrderSet
from hexgame.engine.rng import GameRng
from hexgame.engine.scenario import Scenario, hex_id
from hexgame.engine.state import (
    BoardState,
    GameState,
    Harbor,
    LongestRoute,
    PlayerState,
    RulesConfig,
    SeatInfo,
    TurnState,
)
from hexgame.engine.version import ENGINE_VERSION
from hexgame.engine.words import HarborType, Json, Terrain, Track

_BALANCED_ATTEMPTS = 2_000
_RELAXED_ATTEMPTS = 10_000
_MAX_ATTEMPTS = 12_000
_LOGGER = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class _RegionPlan:
    hexes: tuple[int, ...]
    discovered: bool
    terrains: tuple[Terrain, ...]
    numbers: tuple[int, ...]


@dataclass(frozen=True, slots=True)
class _BoardPlan:
    regions: tuple[_RegionPlan, ...]
    constraints: frozenset[str]
    harbor_edges: tuple[int, ...]
    harbor_types: tuple[HarborType, ...]


class _BoardShuffler:
    """Use consecutive indexes in the board stream, including failed attempts."""

    def __init__(self, rng: GameRng) -> None:
        self.rng = rng
        self.index = 0

    def shuffled[T](self, items: list[T]) -> list[T]:
        result = self.rng.shuffled("board", items, self.index)
        self.index += max(0, len(items) - 1)
        return result


def _islands(scenario: Scenario) -> list[int | None]:
    """The island of every hex: given by the map file, or connected land (BRD-21, SEA-01)."""
    topo = scenario.topo
    islands: list[int | None] = [None] * len(topo.hex_ids)
    for entry in cast(list[Json], scenario.data["hexes"]):
        islands[topo.hex_index[hex_id(entry)]] = cast(int | None, entry.get("island"))
    if all(islands[hex] is not None for hex in range(len(islands)) if topo.hex_is_land[hex]):
        return islands
    # BRD-21: connected land hexes form one island. A group keeps a number the
    # file gives it; unnumbered groups fill the numbers the file left unused
    # first (smallest unused number, largest group first), then count on past
    # the highest number; ties by the first hex in (q, r) order.
    numbers = {island for island in islands if island is not None}
    highest = max(numbers, default=0)
    spare = [number for number in range(1, highest + 1) if number not in numbers]
    fresh = highest + 1
    seen: set[int] = set()
    components: list[list[int]] = []
    for start in range(len(islands)):
        if start in seen or not topo.hex_is_land[start]:
            continue
        group: list[int] = []
        stack: list[int] = [start]
        seen.add(start)
        while stack:
            hex = stack.pop()
            group.append(hex)
            for other in topo.hex_neighbours[hex]:
                if other not in seen and topo.hex_is_land[other]:
                    seen.add(other)
                    stack.append(other)
        components.append(group)
    for group in sorted(components, key=lambda members: (-len(members), min(members))):
        given = {island for island in (islands[hex] for hex in group) if island is not None}
        if given:
            # SEA-01: the file may split connected land into several islands.
            number = min(given)
        else:
            if spare:
                number = spare.pop(0)
            else:
                number = fresh
                fresh += 1
        for hex in group:
            if islands[hex] is None:
                islands[hex] = number
    return islands


def _map_metadata(scenario: Scenario) -> tuple[list[int | None], list[bool]]:
    topo = scenario.topo
    islands = _islands(scenario)
    discovered = [not topo.hex_is_land[hex] for hex in range(len(topo.hex_ids))]
    for region in cast(list[Json], scenario.data["regions"]):
        if not region["discovered"]:
            continue
        region_islands = cast(list[int], region["islands"])
        for hex, island in enumerate(islands):
            if island in region_islands:
                discovered[hex] = True
    return islands, discovered


def _harbor_edges(scenario: Scenario, players: int) -> tuple[int, ...]:
    """SEA-02: with 3 players, the map leaves out one harbor."""
    topo = scenario.topo
    places = cast(list[Json], scenario.data["harbors"]["positions"])
    positions = [entry for entry in places if players >= entry.get("min_players", 0)]
    return tuple(topo.edge_index[f"e:{entry['q']}:{entry['r']}:{entry['side']}"] for entry in positions)


def _make_plan(scenario: Scenario, players: int) -> _BoardPlan:
    islands, _ = _map_metadata(scenario)
    regions: list[_RegionPlan] = []
    for entry in cast(list[Json], scenario.data["regions"]):
        region_islands = cast(list[int], entry["islands"])
        hexes = tuple(
            hex for hex, island in enumerate(islands) if island in region_islands and scenario.topo.hex_is_land[hex]
        )
        pool = cast(dict[str, int], entry["terrain_pool"])
        terrains = tuple(cast(Terrain, kind) for kind, count in pool.items() for _ in range(count))
        numbers = tuple(sorted(cast(list[int], entry["number_pool"]), key=lambda number: number not in (6, 8)))
        regions.append(_RegionPlan(hexes, bool(entry["discovered"]), terrains, numbers))
    edges = _harbor_edges(scenario, players)
    harbor_pool = dict(cast(dict[str, int], scenario.data["harbors"]["types"]))
    harbor_pool["generic"] -= len(scenario.data["harbors"]["positions"]) - len(edges)  # CMP-12
    harbor_types = tuple(cast(HarborType, kind) for kind, count in harbor_pool.items() for _ in range(count))
    constraints = frozenset(cast(list[str], scenario.data.get("constraints", [])))
    return _BoardPlan(tuple(regions), constraints, edges, harbor_types)


def _number_fits(
    hex: int,
    number: int,
    scenario: Scenario,
    terrains: list[Terrain],
    numbers: list[int | None],
    constraints: frozenset[str],
) -> bool:
    # BRD-12: gold never receives a 6 or an 8.
    if number in (6, 8) and terrains[hex] == "gold":
        return False
    for other in scenario.topo.hex_neighbours[hex]:
        other_number = numbers[other]
        if other_number is None:
            continue
        if "no_adjacent_same_number" in constraints and number == other_number:
            return False
        if "no_adjacent_6_8" in constraints and number in (6, 8) and other_number in (6, 8):
            return False
        if "no_adjacent_2_12" in constraints and number in (2, 12) and other_number in (2, 12):
            return False
    return True


def _terrain_ok(scenario: Scenario, terrains: list[Terrain], inside: tuple[int, ...]) -> bool:
    # BRD-14: connected groups of one terrain contain at most two hexes.
    inside_set = set(inside)
    for hex in inside:
        same = sum(
            other in inside_set and terrains[other] == terrains[hex] for other in scenario.topo.hex_neighbours[hex]
        )
        if same > 1:
            return False
    return True


def _crossings_ok(scenario: Scenario, numbers: list[int | None], inside: tuple[int, ...]) -> bool:
    # BRD-14: a vertex in a discovered region has at most 12 pips.
    inside_set = set(inside)
    for around in scenario.topo.vertex_hexes:
        total = 0
        for hex in around:
            if hex not in inside_set:
                continue
            number = numbers[hex]
            if number is not None:
                total += PIPS[number]
        if total > 12:
            return False
    return True


def _average_ok(numbers: list[int | None], terrains: list[Terrain], inside: tuple[int, ...]) -> bool:
    # BRD-14: each resource terrain's average is within 35 percent of the overall average.
    producing = [hex for hex in inside if terrains[hex] not in ("sea", "desert")]
    if not producing:
        return True
    totals: dict[Terrain, int] = {}
    counts: dict[Terrain, int] = {}
    total = 0
    for hex in producing:
        number = numbers[hex]
        pips = PIPS[number] if number is not None else 0
        kind = terrains[hex]
        totals[kind] = totals.get(kind, 0) + pips
        counts[kind] = counts.get(kind, 0) + 1
        total += pips
    count_all = len(producing)
    for kind, count in counts.items():
        # Integer arithmetic is exactly the 35 percent comparison, without floats in the engine.
        if 20 * abs(totals[kind] * count_all - total * count) > 7 * total * count:
            return False
    return True


def _generate_board(
    plan: _BoardPlan, scenario: Scenario, rng: GameRng
) -> tuple[list[Terrain], list[int | None], list[HarborType]]:
    shuffler = _BoardShuffler(rng)
    size = len(scenario.topo.hex_ids)
    for attempt in range(_MAX_ATTEMPTS):
        balanced = attempt < _BALANCED_ATTEMPTS
        constraints = plan.constraints
        if attempt >= _RELAXED_ATTEMPTS:
            # BRD-13: after 10,000 failed attempts, drop only the equal-number limit.
            constraints = plan.constraints - {"no_adjacent_same_number"}
            if attempt == _RELAXED_ATTEMPTS:
                _LOGGER.warning("BRD-13: allowing equal numbers on neighbouring hexes")
        terrains: list[Terrain] = ["sea"] * size
        numbers: list[int | None] = [None] * size
        valid = True
        for region in plan.regions:
            shuffled_terrain = shuffler.shuffled(list(region.terrains))
            for hex, terrain in zip(region.hexes, shuffled_terrain, strict=True):
                terrains[hex] = terrain
            if balanced and region.discovered and not _terrain_ok(scenario, terrains, region.hexes):
                valid = False
                break
            candidates = [hex for hex in shuffler.shuffled(list(region.hexes)) if terrains[hex] != "desert"]
            for number in region.numbers:
                placed = False
                for hex in candidates:
                    if numbers[hex] is not None or not _number_fits(
                        hex, number, scenario, terrains, numbers, constraints
                    ):
                        continue
                    numbers[hex] = number
                    if balanced and region.discovered and not _crossings_ok(scenario, numbers, region.hexes):
                        numbers[hex] = None
                        continue
                    placed = True
                    break
                if not placed:
                    valid = False
                    break
            if not valid:
                break
            if balanced and region.discovered and not _average_ok(numbers, terrains, region.hexes):
                valid = False
                break
        if not valid:
            continue
        harbor_types = shuffler.shuffled(list(plan.harbor_types))
        return terrains, numbers, harbor_types
    raise RuntimeError("could not generate a fair board")


def empty_state(scenario: Scenario, seats: list[SeatInfo], config: RulesConfig) -> GameState:
    """The state before the first event."""
    topo = scenario.topo
    islands, discovered = _map_metadata(scenario)
    pirate = cast(Json, scenario.data["pirate_entry_hex"])
    robber = scenario.data["robber_entry_hex"]
    robber_entry = topo.hex_index[hex_id(cast(Json, robber))] if isinstance(robber, dict) else 0
    deck_ids = {track: list(card_ids(track)) for track in TRACKS}
    cards = {card_id: card_type for track in TRACKS for card_id, card_type in card_ids(track).items()}
    return GameState(
        engine_version=ENGINE_VERSION,
        config=config,
        scenario_id=scenario.id,
        topo=topo,
        players=[
            PlayerState(controller=seat.controller, difficulty=seat.difficulty, supply=dict(SUPPLY)) for seat in seats
        ],
        board=BoardState(
            hex_terrain=["sea"] * len(topo.hex_ids),
            hex_number=[None] * len(topo.hex_ids),
            hex_island=islands,
            hex_discovered=discovered,
            harbors=[Harbor(edge=edge, type="generic") for edge in _harbor_edges(scenario, len(seats))],
            robber_entry_hex=robber_entry,
            pirate_entry_hex=topo.hex_index[hex_id(pirate)],
            home_islands=list(cast(list[int], scenario.data["setup"]["allowed_islands"])),
        ),
        bank=cards_in_game(len(seats)),
        decks=deck_ids,
        cards=cards,
        turn=TurnState(),
        longest_route=LongestRoute(holder=None, lengths=[0] * len(seats)),
    )


def new_game(
    config: RulesConfig, scenario: Scenario, seats: list[SeatInfo], seed: bytes
) -> tuple[GameState, list[Event]]:
    """Create the five setup events and apply them to a new state."""
    state = empty_state(scenario, seats, config)
    rng = GameRng(seed)
    plan = _make_plan(scenario, len(seats))
    terrains, numbers, harbor_types = _generate_board(plan, scenario, rng)
    topo = scenario.topo
    hexes: list[Json] = [
        {
            "hex": topo.hex_ids[hex],
            "terrain": terrains[hex],
            "number": numbers[hex],
            "island": state.board.hex_island[hex],
            "discovered": state.board.hex_discovered[hex],
        }
        for hex in range(len(topo.hex_ids))
    ]
    harbors = [
        {"edge": topo.edge_ids[edge], "type": harbor_type}
        for edge, harbor_type in zip(plan.harbor_edges, harbor_types, strict=True)
    ]
    decks: dict[Track, list[str]] = {
        track: rng.shuffled(f"deck:{track}:1", list(card_ids(track)), 0) for track in TRACKS
    }
    first = rng.draw("seat_order", 0, len(seats))
    seats_json: list[Json] = [
        {"seat": seat, "controller": info.controller, "difficulty": info.difficulty} for seat, info in enumerate(seats)
    ]
    events: list[Event] = [
        GameCreated(config=asdict(config), scenario_id=scenario.id, seats=seats_json),
        BoardGenerated(hexes=hexes, harbors=harbors),
        DecksShuffled(decks=decks),
        SeatOrderSet(first=first),
        PhaseStarted("SETUP_R1", first),
    ]
    for event in events:
        apply_event(state, event)
    return state, events
