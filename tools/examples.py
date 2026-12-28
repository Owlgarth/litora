"""Run the worked examples in game/examples/ and compare them with the engine.

Usage: ./dev.sh proof PRD-07        all examples of one rule, with details
       ./dev.sh proof examples      all examples, only the wrong ones in detail
"""

import sys
from collections import Counter
from pathlib import Path
from typing import Any

import yaml
from hexgame.engine.commands import COMMANDS, EndGame, ForceEndTurn, ResignSeat, ResolveDecision, SetController
from hexgame.engine.constants import CARD_TYPES
from hexgame.engine.engine import Rejected, handle_command, handle_system_command
from hexgame.engine.events import Event
from hexgame.engine.invariants import check_invariants
from hexgame.engine.rng import GameRng, seed_from
from hexgame.engine.state import GameState
from hexgame.engine.testkit.builder import build, with_ids
from hexgame.engine.words import EventDie

type Json = dict[str, Any]
FOLDER = Path(__file__).parent.parent / "examples"
DICE: dict[EventDie, int] = {"ship": 0, "science": 3, "trade": 4, "politics": 5}

SYSTEM: Json = {kind.kind: kind for kind in (ResignSeat, SetController, ForceEndTurn, EndGame)}


class PreparedRng:
    """Gives the prepared dice and picks first, then goes on with a normal seed."""

    def __init__(self) -> None:
        self.rolls: list[list[Any]] = []
        self.steals: list[int] = []
        self.normal = GameRng(seed_from(1))
        self.count: Counter[str] = Counter()

    def draw(self, stream: str, index: int, n: int) -> int:
        if stream.startswith("roll:") and (n != 6 or index != self.count["roll:event"] + 1):
            raise Wrong(
                f"{stream} was drawn as number {index} of {n} instead of number {self.count['roll:event'] + 1} of 6"
            )
        if stream == "steal" and index != self.count["steal"] + 1:
            raise Wrong(f"the steal was drawn as number {index} instead of number {self.count['steal'] + 1}")
        self.count[stream] += 1
        if stream.startswith("roll:") and self.rolls:
            marked, plain, event = self.rolls[0]
            values = {"roll:marked": marked - 1, "roll:plain": plain - 1, "roll:event": DICE[event]}
            if stream == "roll:event":
                self.rolls.pop(0)
            return values[stream]
        if stream == "steal" and self.steals:
            return self.steals.pop(0)
        return self.normal.draw(stream, index, n)


class Wrong(Exception):
    pass


def run_steps(state: GameState, example: Json) -> tuple[GameState, list[Event], Rejected | None]:
    rng, events = PreparedRng(), []
    rng.steals = list(example.get("steals", []))
    steps = example.get("do", [])
    for number, step in enumerate(steps, start=1):
        step = dict(step)
        seat = step.pop("seat", state.turn.active)
        ((word, data),) = step.items()
        if word == "roll":
            rng.rolls.append(data)
            command: Any = COMMANDS["roll_dice"]()
        elif word == "answer":
            open_ones = [d for d in state.pending if d.seat == seat and d.answer is None]
            if not open_ones:
                raise Wrong(f"step {number}: seat {seat} has nothing to answer")
            command = ResolveDecision(open_ones[0].id, data)
        elif word == "play":
            data = dict(data)
            kind = data.pop("card")
            card = next((x for x in state.players[seat].progress_hand if state.cards[x] == kind), None)
            if card is None:
                raise Wrong(f"step {number}: seat {seat} does not hold {kind}")
            if "roll" in data:
                rng.rolls.append([1, 1, data.pop("roll")])
            command = COMMANDS["play_progress_card"](card, data)
        elif word in SYSTEM:
            command = SYSTEM[word](**(data or {}))
        else:
            command = COMMANDS[word](**(data or {}))
        if word in SYSTEM:
            result = handle_system_command(state, command, rng)
        else:
            result = handle_command(state, seat, command, rng)
        if isinstance(result, Rejected):
            if number < len(steps) or "refused" not in example["then"]:
                raise Wrong(
                    f"step {number} ({word}) was refused: {result.code} {result.rule or ''} {result.details or ''}"
                )
            return state, events, result
        if problems := check_invariants(result.state):
            raise Wrong(f"step {number} ({word}) broke something: {'; '.join(problems)}")
        state = result.state
        events += result.events
    return state, events, None


def describe(state: GameState, name: str) -> str:
    """What is at a place, in the words of the examples."""
    board, topo = state.board, state.topo
    if name in topo.vertex_index:
        vertex = topo.vertex_index[name]
        if building := board.buildings.get(vertex):
            words = ["laid_down" if building.laid_down else building.kind, str(building.owner)]
            return " ".join(words + ["wall"] * building.wall + ([building.metropolis] if building.metropolis else []))
        if knight := board.knights.get(vertex):
            return f"knight {knight.owner} level {knight.level}" + (" active" if knight.active else "")
        return "empty"
    if name in topo.edge_index:
        piece = board.routes.get(topo.edge_index[name])
        return f"{piece.kind} {piece.owner}" if piece else "empty"
    index = topo.hex_index[name]
    known = board.hex_discovered[index]
    return f"{board.hex_terrain[index]} {board.hex_number[index] or ''}".strip() if known else "hidden"


def look(state: GameState, word: str, wanted: Any) -> Any:
    """The part of the position that `word` is about, in the same shape as the wanted value."""
    players, ids = state.players, state.topo.hex_ids
    match word:
        case "at":
            return {name: describe(state, name) for name in wanted}
        case "bank":
            return {card: state.bank.get(card, 0) for card in wanted}
        case "vp":
            from hexgame.engine.scoring import compute_vp

            return {seat: compute_vp(state, seat) for seat in wanted}
        case "levels":
            return {seat: {track: players[seat].levels[track] for track in want} for seat, want in wanted.items()}
        case "supply":
            return {seat: {kind: players[seat].supply[kind] for kind in want} for seat, want in wanted.items()}  # type: ignore[index]
        case "progress":
            return {seat: [state.cards[card] for card in players[seat].progress_hand] for seat in wanted}
        case "vp_cards":
            return {seat: [state.cards[card] for card in players[seat].vp_cards] for seat in wanted}
        case "deck_ends":
            return {track: state.cards[state.decks[track][-1]] for track in wanted}
        case "laurels":
            return {seat: players[seat].defender_tokens for seat in wanted}
        case "island_marks":
            return {seat: players[seat].island_bonuses for seat in wanted}
        case "phase":
            return state.turn.phase
        case "active":
            return state.turn.active
        case "turn":
            return state.turn.number
        case "controllers":
            return {seat: players[seat].controller for seat in wanted}
        case "winner":
            return state.winner
        case "raiders":
            return state.barbarian_position
        case "attacks":
            return state.attacks_count
        case "robber" | "pirate":
            place = state.board.robber_hex if word == "robber" else state.board.pirate_hex
            return None if place is None else ids[place]
        case "merchant":
            return [state.board.merchant_owner, ids[state.board.merchant_hex or 0]]
        case "longest_route":
            route = state.longest_route
            return {"holder": route.holder} | ({"lengths": route.lengths} if "lengths" in wanted else {})
        case "offers":
            return sorted(state.trade_offers)
        case "rates":
            from hexgame.engine.rules.trading import bank_rate

            return {seat: {card: bank_rate(state, seat, card) for card in want} for seat, want in wanted.items()}
        case "legal":
            from hexgame.engine.legal_actions import legal_actions

            return {
                seat: {path: dig(legal_actions(state, seat), path) for path in want} for seat, want in wanted.items()
            }
    raise Wrong(f"the example uses an unknown word: {word}")


def dig(value: Any, path: str) -> Any:
    for part in path.split("."):
        value = value[part]
    return sorted(value) if isinstance(value, list) else value


def compare(
    example: Json, start: GameState, state: GameState, events: list[Event], refused: Rejected | None
) -> list[str]:
    then = dict(example["then"])
    wrong = []

    def check(what: str, want: Any, got: Any) -> None:
        if want != got:
            wrong.append(f"{what}\n      should be: {want}\n      is:        {got}")

    if want := then.pop("refused", None):
        check("refused because of", want, refused.rule or str(refused.code) if refused else "not refused")
    moved = {}
    for seat, (old, new) in enumerate(zip(start.players, state.players, strict=True)):
        change = {card: new.hand.get(card, 0) - old.hand.get(card, 0) for card in CARD_TYPES}
        if any(change.values()):
            moved[seat] = {card: number for card, number in change.items() if number}
    check("cards that players got or lost", then.pop("gets", {}), moved)
    asked = [{"seat": d.seat, "kind": d.kind} for d in state.pending if d.answer is None]
    want_asked = then.pop("asks", [])
    check("open decisions", [{"seat": x["seat"], "kind": x["kind"]} for x in want_asked], asked)
    for want, decision in zip(want_asked, [d for d in state.pending if d.answer is None], strict=False):
        for name in set(want) - {"seat", "kind"}:
            got: Any = decision.payload.get(name)
            check(f"{name} of the decision", want[name], sorted(got) if isinstance(want[name], list) and got else got)
    types = [event.type for event in events]
    rest = iter(types)
    want_types = then.pop("events", [])
    if not all(name in rest for name in want_types):
        wrong.append(f"events in this order\n      should be: {want_types}\n      is:        {types}")
    check("events that must not happen", [], [name for name in then.pop("never", []) if name in types])
    for seat, seen in then.pop("sees", {}).items():
        for name, want in seen.items():
            event = next((event for event in events if event.type == name), None)
            allowed = event.seen_by() if event else None
            got = None if event is None else event.to_dict() if allowed is None or seat in allowed else event.public()
            check(f"what seat {seat} sees of {name}", want, got)
    for word, want in then.items():
        got = look(state, word, want)
        check(word, sorted_lists(want), sorted_lists(got) if word == "legal" else got)
    return wrong


def sorted_lists(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: sorted_lists(entry) for key, entry in value.items()}
    return value


def load() -> list[Json]:
    found = []
    for file in sorted(FOLDER.glob("*.yaml")):
        for example in yaml.safe_load(file.read_text(encoding="utf-8")) or []:
            found.append(with_ids(example) | {"file": file.name})
    return found


def rules_of(example: Json) -> list[str]:
    return [example["id"].split(" ")[0], *example.get("also", [])]


def main() -> int:
    wanted = sys.argv[1] if len(sys.argv) > 1 else "examples"
    examples = load()
    if wanted != "examples":
        examples = [example for example in examples if wanted in rules_of(example)]
    right = 0
    for example in examples:
        try:
            start = build(example.get("given", {}))
            problems = compare(example, start, *run_steps(start, example))
        except Wrong as problem:
            problems = [str(problem)]
        except Exception as problem:
            problems = [f"{type(problem).__name__}: {problem}"]
        right += not problems
        if problems or wanted != "examples":
            print(f"{'WRONG' if problems else 'ok   '}  {example['id']}: {example['says']}  ({example['file']})")
        for text in problems:
            print(f"    {text}")
    print(f"{wanted}: {right} of {len(examples)} examples correct")
    return 0 if examples and right == len(examples) else 1


if __name__ == "__main__":
    sys.exit(main())
