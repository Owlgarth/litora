"""Play whole games with random moves and check after every move that nothing is broken.

Now and then, it also tries moves that are not allowed (cheating.py).

Usage: ./dev.sh proof random [--games 200] [--map the_bay] [--seed 1] [--turns 150] [--players 4] [--replay] [--events]
"""

import argparse
import json
import random
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from typing import Any

from cheating import cheat
from hexgame.engine.apply import apply_event
from hexgame.engine.clone import clone
from hexgame.engine.commands import COMMANDS, Command
from hexgame.engine.constants import CARD_TYPES, RESOURCES
from hexgame.engine.engine import Rejected, handle_command
from hexgame.engine.invariants import check_invariants
from hexgame.engine.legal_actions import legal_actions
from hexgame.engine.new_game import new_game
from hexgame.engine.rng import GameRng, seed_from
from hexgame.engine.scenario import load_scenario
from hexgame.engine.serialize import event_from_plain, event_to_plain, state_from_json, state_hash, to_canonical_json
from hexgame.engine.state import GameState, RulesConfig, SeatInfo

type Json = dict[str, Any]


class Broken(Exception):
    pass


def some_cards(rng: random.Random, pile: Json, count: int) -> Json:
    cards = [card for card in CARD_TYPES for _ in range(pile.get(card, 0))]
    return dict(Counter(rng.sample(cards, count)))


def answer(state: GameState, seat: int, decision: Json, rng: random.Random) -> Json:
    kind, data, hand = decision["kind"], decision["payload"], state.players[seat].hand
    match kind:
        case "discard_cards" | "give_cards":
            return {"cards": some_cards(rng, hand, data["count"])}
        case "discard_progress_cards":
            return {"card_ids": rng.sample(state.players[seat].progress_hand, data["count"])}
        case "move_robber" | "move_pirate":
            return {"hex": rng.choice(data["allowed_hexes"])}
        case "choose_robber_or_pirate":
            return {"target": rng.choice(["robber", "pirate"])}
        case "choose_steal_victim":
            return {"seat": rng.choice(data["candidates"])}
        case "choose_free_resource":
            return {"resource": rng.choice([None, *(card for card in RESOURCES if state.bank.get(card, 0))])}
        case "choose_gold_resources":
            bank = {card: state.bank.get(card, 0) for card in RESOURCES}
            return {"resources": some_cards(rng, bank, data["count"])}
        case "choose_pillaged_city" | "relocate_displaced_knight" | "choose_knight_to_remove":
            return {"vertex": rng.choice(data["options"])}
        case "choose_progress_deck":
            return {"track": rng.choice(data["non_empty_decks"])}
        case "place_free_route":
            places = [(kind, edge) for kind, edges in data["edges"].items() for edge in edges]
            piece, edge = rng.choice(places)
            return {"forfeit": True} if rng.random() < 0.1 else {"piece": piece, "edge": edge}
        case "give_commodity":
            return {"commodity": rng.choice([card for card in ("paper", "cloth", "coin") if hand.get(card, 0)])}
        case "pick_cards_from_hand":
            return {"cards": some_cards(rng, data["revealed_hand"], data["count"])}
        case "pick_progress_card":
            return {"card_id": rng.choice([None, *(entry["card_id"] for entry in data["revealed_cards"])])}
        case "place_defected_knight":
            if rng.random() < 0.1:
                return {"skip": True}
            return {"vertex": rng.choice(data["options"]), "level": rng.choice(data["levels"])}
    raise Broken(f"nobody knows how to answer {kind}")


def card_params(card: Json, rng: random.Random) -> Json:
    options = card["param_options"]
    if card["card_type"] == "discount_improvement":
        track = rng.choice(options["track"])
        places = options["metropolis_vertex"].get(track)
        return {"track": track} | ({"metropolis_vertex": rng.choice(places)} if places else {})
    if card["card_type"] == "swap_numbers":
        a, b = rng.sample(options["hex_a"], 2)
        return {"hex_a": a, "hex_b": b}
    if card["card_type"] == "free_promotions":
        return {"knights": rng.sample(options["knights"], 1)}
    return {name: rng.choice(values) for name, values in options.items()}


def moves(state: GameState, seat: int, legal: Json, rng: random.Random) -> list[list[Json]]:
    """Everything that is possible, in groups, so that one kind with many places is not chosen all the time."""
    groups: list[list[Json]] = []
    if setup := legal.get("setup"):
        kind = "place_setup_settlement" if state.turn.phase == "SETUP_R1" else "place_setup_city"
        groups.append([{"kind": kind, "vertex": v} for v in setup.get("vertices", [])])
        for piece, edges in setup.get("edges", {}).items():
            groups.append([{"kind": "place_setup_route", "edge": e, "piece": piece} for e in edges])
    if legal["can_roll"]:
        groups.append([{"kind": "roll_dice"}])
    for card in legal.get("playable_cards", []):
        params = card_params(card, rng)
        groups.append([{"kind": "play_progress_card", "card_id": card["card_id"], "params": params}])
    groups.append(
        [{"kind": "discard_progress_card", "card_id": c} for c in legal.get("discardable_progress_cards", [])]
    )
    if build := legal.get("build"):
        for name, entry in build.items():
            place = "edge" if "edges" in entry else "vertex"
            places = entry.get("edges", entry.get("vertices")) if entry["affordable"] else []
            groups += [[{"kind": f"build_{name}", place: p} for p in places]] * (1 if name in ("road", "ship") else 3)
        groups.append(
            [
                {"kind": "move_ship", "from_edge": a, "to_edge": b}
                for a, places in legal.get("move_ship", {}).items()
                for b in places
            ]
        )
        for track, entry in legal.get("improve", {}).items():
            if entry["allowed"] and entry["affordable"]:
                places = entry["metropolis_vertices"] if entry["gives_metropolis"] else [None]
                groups.append([{"kind": "improve_city", "track": track, "metropolis_vertex": p} for p in places])
        if "knights" in legal:
            groups += knight_moves(legal["knights"], rng)
        groups.append(bank_trades(state, seat, legal.get("bank_rates", {}), rng))
        owned = [card for card in RESOURCES if state.players[seat].hand.get(card, 0)]
        targets = legal.get("exchange_targets", []) if owned else []
        groups.append(
            [{"kind": "commodity_exchange_offer", "target": t, "resource": rng.choice(owned)} for t in targets]
        )
    if legal.get("trade"):
        groups.append(player_trades(state, seat, legal["trade"], rng))
    return [group for group in groups if group]


def knight_moves(knights: Json, rng: random.Random) -> list[list[Json]]:
    groups = []
    for name in ("recruit", "promote", "activate"):
        if knights[name]["affordable"]:
            groups.append([{"kind": f"{name}_knight", "vertex": v} for v in knights[name]["vertices"]])
    for name in ("move", "displace"):
        pairs = [(a, b) for a, places in knights[name].items() for b in places]
        groups.append([{"kind": f"{name}_knight", "from_vertex": a, "to_vertex": b} for a, b in pairs])
    for name in ("robber", "pirate"):
        hexes = knights[f"{name}_hexes"]
        starts = knights[f"chase_{name}"]
        groups.append([{"kind": f"chase_{name}", "knight_vertex": v, "hex": rng.choice(hexes)} for v in starts])
    return groups


def bank_trades(state: GameState, seat: int, rates: Json, rng: random.Random) -> list[Json]:
    hand = state.players[seat].hand
    result = []
    for card, rate in rates.items():
        wanted = [other for other in CARD_TYPES if other != card and state.bank.get(other, 0)]
        if hand.get(card, 0) >= rate and wanted:
            result.append({"kind": "bank_trade", "give": {card: rate}, "receive": {rng.choice(wanted): 1}})
    return result


def player_trades(state: GameState, seat: int, trade: Json, rng: random.Random) -> list[Json]:
    result: list[Json] = []
    hand = state.players[seat].hand
    for offer in state.trade_offers.values():
        if offer.seat == seat:
            result += [
                {"kind": "confirm_trade", "offer_id": offer.id, "with_seat": other}
                for other in offer.accepted
                if all(state.players[other].hand.get(card, 0) >= n for card, n in offer.receive.items())
            ]
            result.append({"kind": "cancel_trade", "offer_id": offer.id})
        elif seat in offer.to and seat not in offer.accepted:
            can_pay = all(hand.get(card, 0) >= n for card, n in offer.receive.items())
            response = "accept" if can_pay else "decline"
            result.append({"kind": "respond_trade", "offer_id": offer.id, "response": response})
    if trade["can_propose"] and rng.random() < 0.3:
        give = rng.choice(list(hand))
        receive = rng.choice([card for card in CARD_TYPES if card != give])
        result.append({"kind": "propose_trade", "give": {give: 1}, "receive": {receive: 1}})
    return result


def to_command(data: Json) -> Command:
    return COMMANDS[data["kind"]](**{key: value for key, value in data.items() if key != "kind"})


def play(number: int, args: argparse.Namespace) -> tuple[str, list[str], Counter[str]]:
    rng, seed = random.Random(number), GameRng(seed_from(number))
    seats, scenario = [SeatInfo("bot", "easy") for _ in range(args.players)], load_scenario(args.map)
    state, _ = new_game(RulesConfig(**scenario.settings()), scenario, seats, seed_from(number))
    seen: Counter[str] = Counter()
    history: list[Json] = []
    try:
        while state.turn.phase != "GAME_OVER" and state.turn.number <= args.turns:
            seat, command = choose(state, rng)
            history.append({"seat": seat, **command})
            before = state_hash(state) if args.replay else ""
            if rng.random() < args.cheat and (problems := cheat(state, rng, seed)):
                history.append({"seat": "all", "kind": "forbidden moves"})
                raise Broken("\n    ".join(problems[:5]))
            result = handle_command(state, seat, to_command(command), seed)
            if isinstance(result, Rejected):
                raise Broken(f"refused although it was legal: {result.code} {result.rule}")
            if problems := check_invariants(result.state):
                raise Broken("; ".join(problems))
            if args.replay:
                check_replay(state, before, result)
            seen.update(event.type for event in result.events)
            state = result.state
    except Broken as problem:
        return "broken", [f"game {number}, move {len(history)}: {problem}", f"  last move: {history[-1:]}"], seen
    except Exception as problem:
        text = f"game {number}, move {len(history)}: {type(problem).__name__}: {problem}"
        return "broken", [text, f"  last move: {history[-1:]}"], seen
    return ("won" if state.winner is not None else "stopped"), [], seen


def choose(state: GameState, rng: random.Random) -> tuple[int, Json]:
    for decision in state.pending:
        if decision.answer is None:
            legal = legal_actions(state, decision.seat)["decisions"][0]
            payload = answer(state, decision.seat, legal, rng)
            return decision.seat, {"kind": "resolve_decision", "decision_id": legal["id"], "payload": payload}
    active = state.turn.active
    if state.trade_offers and rng.random() < 0.5:
        seat = rng.randrange(len(state.players))
        if options := player_trades(
            state, seat, legal_actions(state, seat).get("trade") or {"can_propose": False}, rng
        ):
            return seat, rng.choice([option for option in options])
    legal = legal_actions(state, active)
    groups = moves(state, active, legal, rng)
    if legal["can_end_turn"] and (not groups or rng.random() < 0.25):
        return active, {"kind": "end_turn"}
    if not groups:
        raise Broken(f"stuck: seat {active} can do nothing in {state.turn.phase}")
    return active, rng.choice(rng.choice(groups))


def check_replay(old: GameState, before: str, result: Any) -> None:
    """The old state must not have changed, and the saved events must lead to the same new state."""
    if state_hash(old) != before:
        raise Broken("the command changed the old state")
    copy = state_from_json(to_canonical_json(old), old.topo)
    for event in result.events:
        apply_event(copy, event_from_plain(json.loads(json.dumps(event_to_plain(event)))))
    if to_canonical_json(copy) != to_canonical_json(result.state):
        raise Broken("the saved events do not lead to the same position")
    if to_canonical_json(clone(result.state)) != to_canonical_json(result.state):
        raise Broken("the copy of a state is different")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--games", type=int, default=200)
    parser.add_argument("--map", default="the_bay")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--turns", type=int, default=150)
    parser.add_argument("--players", type=int, default=4)
    parser.add_argument("--cheat", type=float, default=0.02, help="how often forbidden moves are tried (0 to 1)")
    parser.add_argument("--replay", action="store_true", help="also save and load after every move (slower)")
    parser.add_argument("--events", action="store_true", help="print how often each event happened")
    args = parser.parse_args()
    numbers = range(args.seed, args.seed + args.games)
    with ProcessPoolExecutor() as pool:
        results = list(pool.map(play, numbers, [args] * args.games, chunksize=4))
    problems = [text for result in results for text in result[1]]
    print("\n".join(problems[:20]))
    seen = sum((result[2] for result in results), Counter())
    if args.events:
        print("\n".join(f"{name:28}{seen[name]}" for name in sorted(seen)))
    ends = Counter(result[0] for result in results)
    print(f"{ends['won']} won, {ends['stopped']} stopped after {args.turns} turns")
    print(f"{args.games} games, {ends['broken']} broken")
    return 1 if ends["broken"] else 0


if __name__ == "__main__":
    sys.exit(main())
