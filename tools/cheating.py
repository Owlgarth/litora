"""Try forbidden and nonsensical moves. The random games use it (./dev.sh proof random).

`cheat` compares the answers of the engine with the list of legal actions in both directions: what is on the list has to
work, and what is not on the list has to be refused. Whatever a player sends, the engine must answer and never fail.
"""

import random
from collections.abc import Iterator
from typing import Any

from hexgame.engine.commands import COMMANDS
from hexgame.engine.constants import CARD_TYPES
from hexgame.engine.engine import Rejected, handle_command
from hexgame.engine.invariants import check_invariants
from hexgame.engine.legal_actions import legal_actions
from hexgame.engine.rng import GameRng
from hexgame.engine.state import GameState

type Json = dict[str, Any]

JUNK: tuple[Any, ...] = (None, True, -1, 0, 99, 1.5, "", "x", "v:99:99:N", "e:99:99:W", [], [None], ["x"], {}, {"x": 1})
JUNK_CARDS: tuple[Any, ...] = (
    {"ore": -1},
    {"ore": 0},
    {"ore": 1.5},
    {"ore": True},
    {"ore": "1"},
    {"gold": 1},
    {"ore": 40},
    {"wool": 1, "ore": -1},
)
# Entries of legal_actions and the commands that belong to them. The last word is the name of the place.
PLACES = {
    "build.road": ("build_road", "edge"),
    "build.ship": ("build_ship", "edge"),
    "build.settlement": ("build_settlement", "vertex"),
    "build.city": ("build_city", "vertex"),
    "build.city_wall": ("build_city_wall", "vertex"),
    "knights.recruit": ("recruit_knight", "vertex"),
    "knights.promote": ("promote_knight", "vertex"),
    "knights.activate": ("activate_knight", "vertex"),
}
PAIRS = {
    "knights.move": ("move_knight", "from_vertex", "to_vertex"),
    "knights.displace": ("displace_knight", "from_vertex", "to_vertex"),
    "move_ship": ("move_ship", "from_edge", "to_edge"),
}


def find(legal: Json, path: str) -> Any:
    value: Any = legal
    for part in path.split("."):
        value = value.get(part) if value else None
    return value


def cheat(state: GameState, rng: random.Random, seed: GameRng) -> list[str]:
    problems = []
    for seat in range(len(state.players)):
        if seat != state.turn.active:
            legal = legal_actions(state, seat)
            wrong = [name for name, value in legal.items() if value and name not in ("decisions", "trade")]
            if wrong:
                problems.append(f"it is not the turn of seat {seat}, but its legal actions contain {wrong}")
    for seat, kind, values, allowed in attempts(state, rng):
        try:
            result = handle_command(state, seat, COMMANDS[kind](**values), seed)
        except Exception as problem:
            problems.append(
                f"{kind} {values} of seat {seat} makes the engine fail: {type(problem).__name__}: {problem}"
            )
            continue
        worked = not isinstance(result, Rejected)
        if allowed is not None and worked != allowed:
            answer = "worked although it is not legal" if worked else f"was refused although it is legal: {result}"
            problems.append(f"{kind} {values} of seat {seat} {answer}")
        if not isinstance(result, Rejected) and (broken := check_invariants(result.state)):
            problems.append(f"{kind} {values} of seat {seat} broke something: {'; '.join(broken)}")
    return problems


def attempts(state: GameState, rng: random.Random) -> Iterator[tuple[int, str, Json, bool | None]]:
    """Seat, command, its values, and whether it has to work. None: both is fine, but it must not break anything."""
    active, topo = state.turn.active, state.topo
    others = [seat for seat in range(len(state.players)) if seat != active]
    other = rng.choice(others)
    edges, vertices = rng.sample(topo.edge_ids, 6), rng.sample(topo.vertex_ids, 6)
    for kind, values in (
        ("roll_dice", {}),
        ("end_turn", {}),
        ("build_road", {"edge": edges[0]}),
        ("build_city", {"vertex": vertices[0]}),
        ("improve_city", {"track": "trade"}),
        ("bank_trade", {"give": {"ore": 4}, "receive": {"wool": 1}}),
    ):
        yield other, kind, values, False  # it is not their turn
    yield from decision_attempts(state, rng, other)
    if state.pending:
        yield active, "end_turn", {}, False
        return
    legal = legal_actions(state, active)
    yield active, "roll_dice", {}, legal["can_roll"]
    yield active, "end_turn", {}, legal["can_end_turn"]
    yield from setup_attempts(state, legal, edges, vertices)
    for path, (kind, name) in PLACES.items():
        entry = find(legal, path) or {"affordable": False, f"{name}s": [], "vertices": []}
        good = entry["edges" if name == "edge" else "vertices"]
        for place in [*(edges if name == "edge" else vertices), *rng.sample(good, min(3, len(good)))]:
            yield active, kind, {name: place}, place in good and entry["affordable"]
        yield active, kind, {name: rng.choice(JUNK)}, False
    occupied = {"edge": sorted(state.board.routes), "vertex": sorted([*state.board.buildings, *state.board.knights])}
    for path, (kind, first, second) in PAIRS.items():
        pairs = find(legal, path) or {}
        names = topo.edge_ids if "edge" in first else topo.vertex_ids
        taken = [names[index] for index in occupied["edge" if "edge" in first else "vertex"]]
        starts = rng.sample(taken, min(3, len(taken))) + rng.sample(sorted(pairs), min(2, len(pairs)))
        for start in starts:
            good = pairs.get(start, [])
            for target in [*rng.sample(names, 3), *rng.sample(taken, min(3, len(taken))), *good[:2]]:
                yield active, kind, {first: start, second: target}, target in good
    yield from other_attempts(state, legal, rng, other)


def setup_attempts(
    state: GameState, legal: Json, edges: list[str], vertices: list[str]
) -> Iterator[tuple[int, str, Json, bool | None]]:
    seat, setup = state.turn.active, legal["setup"] or {}
    now = "place_setup_settlement" if state.turn.phase == "SETUP_R1" else "place_setup_city"
    for vertex in [*vertices, *setup.get("vertices", [])[:3]]:
        for kind in ("place_setup_settlement", "place_setup_city"):
            yield seat, kind, {"vertex": vertex}, kind == now and vertex in setup.get("vertices", [])
    for edge in [*edges, *setup.get("edges", {}).get("road", []), None]:
        for piece in ("road", "ship", "city"):
            good = setup.get("edges", {}).get(piece, [])
            yield seat, "place_setup_route", {"edge": edge, "piece": piece}, edge in good


def decision_attempts(state: GameState, rng: random.Random, other: int) -> Iterator[tuple[int, str, Json, bool | None]]:
    yield other, "resolve_decision", {"decision_id": "d:999999", "payload": {}}, False
    for decision in state.pending:
        words = ("cards", "resources", "resource", "commodity", "hex", "vertex", "seat", "target", "track", "card_id")
        more = ("card_ids", "piece", "edge", "level", "forfeit", "skip")
        strange: list[Json] = [{}, {"x": 1}, {"cards": {}}, {"card_ids": ["x", "x"]}, {"piece": [], "edge": []}]
        strange += [{word: rng.choice(JUNK)} for word in (*words, *more)]
        strange += [{word: cards} for word in ("cards", "resources") for cards in JUNK_CARDS]
        done = decision.answer is not None
        for payload in strange:
            # None is a real answer to some questions, and a joker value can happen to be right
            yield (
                decision.seat,
                "resolve_decision",
                {"decision_id": decision.id, "payload": payload},
                False if done else None,
            )
        wrong = (decision.seat + 1) % len(state.players)
        yield wrong, "resolve_decision", {"decision_id": decision.id, "payload": {}}, False


def other_attempts(
    state: GameState, legal: Json, rng: random.Random, other: int
) -> Iterator[tuple[int, str, Json, bool | None]]:
    active, action = state.turn.active, state.turn.phase == "ACTION"
    for track in ("science", "trade", "politics"):
        entry = (legal.get("improve") or {}).get(track)
        works = bool(entry and entry["allowed"] and entry["affordable"])
        place = entry["metropolis_vertices"][0] if works and entry["gives_metropolis"] else None
        yield active, "improve_city", {"track": track, "metropolis_vertex": place}, works
        yield active, "improve_city", {"track": track, "metropolis_vertex": "v:0:0:N"}, None if works else False
    yield active, "improve_city", {"track": rng.choice(JUNK)}, False
    hand, rates = state.players[active].hand, legal.get("bank_rates") or {}
    for _ in range(6):
        give, receive = rng.sample(CARD_TYPES, 2)
        number, wanted = rng.randint(1, 9), rng.randint(1, 3)
        rate = rates.get(give, 99)
        enough = hand.get(give, 0) >= number and state.bank.get(receive, 0) >= wanted
        works = action and number % rate == 0 and number // rate == wanted and enough
        yield active, "bank_trade", {"give": {give: number}, "receive": {receive: wanted}}, works
    for cards in JUNK_CARDS:
        yield active, "bank_trade", {"give": cards, "receive": {"wool": 1}}, False
        yield active, "propose_trade", {"give": cards, "receive": {"brick": 1}}, False
    for seat, to in ((active, [active]), (active, []), (active, [77]), (other, [other]), (other, [77])):
        cards = state.players[seat].hand
        give = next(iter(cards), "ore")
        want = next(card for card in CARD_TYPES if card != give)
        yield seat, "propose_trade", {"give": {give: 1}, "receive": {want: 1}, "to": to}, False
        yield seat, "propose_trade", {"give": {give: 1}, "receive": {give: 1}}, False
        yield seat, "propose_trade", {"give": {give: cards.get(give, 0) + 1}, "receive": {want: 1}}, False
    for offer in state.trade_offers.values():
        yield offer.seat, "respond_trade", {"offer_id": offer.id, "response": "accept"}, False
        yield other, "respond_trade", {"offer_id": offer.id, "response": "maybe"}, False
        strangers = [seat for seat in range(len(state.players)) if seat not in offer.accepted]
        yield offer.seat, "confirm_trade", {"offer_id": offer.id, "with_seat": rng.choice(strangers)}, False
        for seat in offer.accepted:  # the cards can be gone by now (TRD-13)
            if any(state.players[seat].hand.get(card, 0) < n for card, n in offer.receive.items()):
                yield offer.seat, "confirm_trade", {"offer_id": offer.id, "with_seat": seat}, False
        if other != offer.seat:
            yield other, "cancel_trade", {"offer_id": offer.id}, False
    yield other, "respond_trade", {"offer_id": "t:999999", "response": "accept"}, False
    knights = legal.get("knights") or {}
    for name in ("robber", "pirate"):
        good, hexes = knights.get(f"chase_{name}", []), knights.get(f"{name}_hexes", [])
        for vertex in [state.topo.vertex_ids[v] for v in sorted(state.board.knights)][:4]:
            for hex in rng.sample(state.topo.hex_ids, 3):
                works = vertex in good and hex in hexes
                yield active, f"chase_{name}", {"knight_vertex": vertex, "hex": hex}, works
    cards = {card["card_id"] for card in legal["playable_cards"]}
    for card in [*state.players[active].progress_hand, *state.players[other].progress_hand, "pc_science_01", "x"]:
        yield active, "discard_progress_card", {"card_id": card}, card in legal["discardable_progress_cards"]
        for name in ("vertex", "hex", "edge", "target", "track", "resource", "commodity", "card_type", "knights"):
            allowed = None if card in cards else False
            yield active, "play_progress_card", {"card_id": card, "params": {name: rng.choice(JUNK)}}, allowed
        numbers = {
            "marked_die": rng.choice(JUNK),
            "plain_die": rng.choice(JUNK),
            "hex_a": "x",
            "hex_b": rng.choice(JUNK),
        }
        yield active, "play_progress_card", {"card_id": card, "params": numbers}, None if card in cards else False
        yield other, "play_progress_card", {"card_id": card, "params": {}}, False
    targets = legal.get("exchange_targets") or []
    for seat in range(len(state.players)):
        for card in ("ore", "wool", "coin", rng.choice(JUNK)):
            owned = card in ("ore", "wool") and hand.get(card, 0) > 0
            values = {"target": seat, "resource": card}
            yield active, "commodity_exchange_offer", values, action and seat in targets and owned
