"""Build any position from a short description. Worked examples and test situations use it.

`build(given)` takes a dictionary. Everything that is not mentioned is as after the setup, but with an empty board.
Places can be written as IDs, as `c:1:-1:NE` (the north-east corner of the hex 1, -1) or as `s:1:-1:E` (its east side).
"""

import json
from importlib.resources import files
from typing import Any

from hexgame.engine import constants as c
from hexgame.engine.apply.tools import knight_kind
from hexgame.engine.invariants import check_invariants
from hexgame.engine.new_game import empty_state
from hexgame.engine.scenario import Scenario, load_scenario, scenario_from
from hexgame.engine.scoring import route_length
from hexgame.engine.state import (
    Building,
    Dice,
    GameState,
    Knight,
    LongestRoute,
    Metropolis,
    RoutePiece,
    RulesConfig,
    SeatInfo,
    TurnState,
)
from hexgame.engine.words import Json

CORNERS = {
    "N": (0, 0, "N"),
    "NE": (1, -1, "S"),
    "SE": (0, 1, "N"),
    "S": (0, 0, "S"),
    "SW": (-1, 1, "N"),
    "NW": (0, -1, "S"),
}
SIDES = {
    "NE": (0, 0, "NE"),
    "E": (1, 0, "W"),
    "SE": (0, 1, "NW"),
    "SW": (-1, 1, "NE"),
    "W": (0, 0, "W"),
    "NW": (0, 0, "NW"),
}


def place(name: str) -> str:
    """The ID for `c:q:r:corner` or `s:q:r:side`. Other texts stay as they are."""
    if not name.startswith(("c:", "s:")):
        return name
    kind, q, r, where = name.split(":")
    dq, dr, side = (CORNERS if kind == "c" else SIDES)[where]
    return f"{'v' if kind == 'c' else 'e'}:{int(q) + dq}:{int(r) + dr}:{side}"


def with_ids(value: Any) -> Any:
    if isinstance(value, str):
        return place(value)
    if isinstance(value, dict):
        return {with_ids(key): with_ids(entry) for key, entry in value.items()}
    if isinstance(value, list):
        return [with_ids(entry) for entry in value]
    return value


def practice_board() -> tuple[Scenario, Json]:
    data = json.loads(files("hexgame.engine.testkit").joinpath("practice.json").read_text(encoding="utf-8"))
    return scenario_from(data), data["fixed"]


def build(given: Json) -> GameState:
    given = with_ids(given)
    unknown = set(given) - KEYS
    if unknown:
        raise ValueError(f"unknown words in this position: {sorted(unknown)}")
    if "map" in given:
        scenario, fixed = load_scenario(given["map"]), given["board"]
    else:
        scenario, fixed = practice_board()
    info = [SeatInfo(kind) for kind in given.get("controllers", ["human"] * given.get("players", 4))]
    state = empty_state(scenario, info, RulesConfig(**given.get("config", {})))
    _board(state, fixed, given)
    _pieces(state, given)
    _players(state, given)
    _cards(state, given)
    _turn(state, given.get("turn", {}))
    if problems := check_invariants(state):
        raise ValueError(f"this position is not possible: {'; '.join(problems)}")
    return state


def _board(state: GameState, fixed: Json, given: Json) -> None:
    board, topo = state.board, state.topo
    for name, (terrain, number) in fixed["hexes"].items():
        board.hex_terrain[topo.hex_index[name]] = terrain
        board.hex_number[topo.hex_index[name]] = number
    for harbor, kind in zip(board.harbors, fixed["harbors"], strict=True):
        harbor.type = kind
    deserts = [
        i for i, t in enumerate(board.hex_terrain) if t == "desert" and board.hex_island[i] in board.home_islands
    ]
    board.robber_entry_hex = deserts[0]
    for name in given.get("discovered", []):
        board.hex_discovered[topo.hex_index[name]] = True
    for name, terrain in given.get("terrains", {}).items():
        board.hex_terrain[topo.hex_index[name]] = terrain
    for name, number in given.get("numbers", {}).items():
        board.hex_number[topo.hex_index[name]] = number
    if "robber" in given or "pirate" in given or given.get("attacks"):
        state.attacks_count = given.get("attacks", 1)
        board.robber_hex = topo.hex_index[given["robber"]] if "robber" in given else board.robber_entry_hex
        board.pirate_hex = topo.hex_index[given["pirate"]] if "pirate" in given else board.pirate_entry_hex
    if "merchant" in given:
        board.merchant_owner, name = given["merchant"]
        board.merchant_hex = topo.hex_index[name]
    state.barbarian_position = given.get("raiders", 0)


def _pieces(state: GameState, given: Json) -> None:
    board, topo, players = state.board, state.topo, state.players
    kinds: Json = {"settlements": "settlement", "cities": "city", "laid_down": "settlement"}
    for word, kind in kinds.items():
        for seat, places in given.get(word, {}).items():
            for name in places:
                flat = word == "laid_down"
                board.buildings[topo.vertex_index[name]] = Building(seat, kind, laid_down=flat)
                players[seat].supply["city" if flat or kind == "city" else "settlement"] -= 1
    for seat, places in given.get("walls", {}).items():
        for name in places:
            board.buildings[topo.vertex_index[name]].wall = True
            players[seat].supply["city_wall"] -= 1
    for track, entry in given.get("metropolises", {}).items():
        vertex = topo.vertex_index[entry["at"]]
        building = board.buildings[vertex]
        building.metropolis = track
        state.metropolises[track] = Metropolis(building.owner, vertex, entry.get("permanent", False))
    pieces: Json = {"roads": "road", "ships": "ship"}
    for word, piece in pieces.items():
        for seat, places in given.get(word, {}).items():
            for name in places:
                board.routes[topo.edge_index[name]] = RoutePiece(seat, piece)
                players[seat].supply[piece] -= 1
    for seat, places in given.get("knights", {}).items():
        for number, (name, words) in enumerate(places.items(), start=1):
            level, _, active = str(words).partition(" ")
            knight = Knight(f"k:{seat}:{number}", seat, int(level), active == "active")
            board.knights[topo.vertex_index[name]] = knight
            players[seat].supply[knight_kind(int(level))] -= 1
            state.counters[f"knight:{seat}"] = number
    holder = given.get("longest_route")
    if holder:
        state.longest_route = LongestRoute(holder.get("holder"), list(holder["lengths"]))
    else:
        state.longest_route.lengths = [route_length(state, seat) for seat in range(len(players))]


def _players(state: GameState, given: Json) -> None:
    for seat, cards in given.get("hands", {}).items():
        state.players[seat].hand = dict(cards)
        for card, number in cards.items():
            state.bank[card] -= number
    for card, number in given.get("bank", {}).items():
        # The bank has exactly this number. The last player holds the rest.
        state.players[-1].hand[card] = state.players[-1].hand.get(card, 0) + state.bank[card] - number
        state.bank[card] = number
    for pile in (state.bank, *(player.hand for player in state.players)):
        for card in [card for card, number in pile.items() if number == 0]:
            del pile[card]
    for seat, levels in given.get("levels", {}).items():
        state.players[seat].levels |= levels
    for seat, number in given.get("laurels", {}).items():
        state.players[seat].defender_tokens = number
    for seat, islands in given.get("island_marks", {}).items():
        state.players[seat].island_bonuses = list(islands)


def _cards(state: GameState, given: Json) -> None:
    """Cards are named by their type. The builder takes a free copy from the deck."""

    def take(kind: str) -> str:
        track = next(track for track in c.TRACKS if kind in c.DECKS[track])
        card = next(card for card in state.decks[track] if state.cards[card] == kind)
        state.decks[track].remove(card)
        return card

    for seat, kinds in given.get("progress", {}).items():
        state.players[seat].progress_hand = [take(kind) for kind in kinds]
    for seat, kinds in given.get("vp_cards", {}).items():
        state.players[seat].vp_cards = [take(kind) for kind in kinds]
    for track, kinds in given.get("decks", {}).items():
        top = [take(kind) for kind in kinds]
        state.decks[track] = top + state.decks[track]
    for track in given.get("empty_decks", []):
        # The cards have to be somewhere. As cards in hand, they would break the limit, so they lie with the VP cards of
        # the last player. Do not look at that player's points in such an example.
        state.players[-1].vp_cards += state.decks[track]
        state.decks[track] = []


def _turn(state: GameState, turn: Json) -> None:
    active = turn.get("active", 0)
    knights = [
        knight.id for _, knight in sorted(state.board.knights.items()) if knight.owner == active and knight.active
    ]
    dice = turn.get("dice")
    state.turn = TurnState(
        number=turn.get("number", 0 if str(turn.get("phase", "")).startswith("SETUP") else 5),
        active=active,
        phase=turn.get("phase", "ACTION"),
        dice=Dice(*dice) if dice else None,
        eligible_knights=[
            knight.id
            for vertex, knight in sorted(state.board.knights.items())
            if knight.id in knights and state.topo.vertex_ids[vertex] not in turn.get("not_ready", [])
        ],
        built_ships=[state.topo.edge_index[name] for name in turn.get("built_ships", [])],
        ship_moved=turn.get("ship_moved", False),
        rate_boosts=list(turn.get("rate_boosts", [])),
        exchange_targets=list(turn.get("exchange_targets", [])),
    )
    state.first_seat = turn.get("first", 0)


KEYS = set(
    [
        "map",
        "board",
        "players",
        "controllers",
        "config",
        "discovered",
        "terrains",
        "numbers",
        "robber",
        "pirate",
        "attacks",
        "merchant",
        "raiders",
        "settlements",
        "cities",
        "laid_down",
        "walls",
        "metropolises",
        "roads",
        "ships",
        "knights",
        "longest_route",
        "hands",
        "bank",
        "levels",
        "laurels",
        "island_marks",
        "progress",
        "vp_cards",
        "decks",
        "empty_decks",
        "turn",
    ]
)
