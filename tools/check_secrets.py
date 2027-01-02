"""Check that no player learns something that the rules keep secret (H-1 to H-4).

In many positions of random games, everything that a player must not know is changed: the cards of the others, the order
of the decks, the uncharted hexes. What this player sees and can do has to stay exactly the same.
"""

import argparse
import json
import random
import sys
from concurrent.futures import ProcessPoolExecutor
from typing import Any

from random_games import choose, to_command

from hexgame.engine.clone import clone
from hexgame.engine.constants import TRACKS, VP_CARDS, track_of
from hexgame.engine.engine import Rejected, handle_command
from hexgame.engine.new_game import new_game
from hexgame.engine.projection import project_event, project_view
from hexgame.engine.rng import GameRng, seed_from
from hexgame.engine.scenario import load_scenario
from hexgame.engine.state import GameState, RulesConfig, SeatInfo

MAPS = ("the_bay", "four_corners", "three_large_islands")  # for 3 or 4 players
LARGE_MAP = "long_shore"  # for 5 or 6
# Keys that must never appear anywhere in a view.
FORBIDDEN_KEYS = {"seed", "flow", "counters", "decks_order", "answer"}


def change_secrets(state: GameState, seat: int, rng: random.Random) -> GameState:
    """The same game for `seat`, but with other secrets."""
    twin = clone(state)
    others = [number for number in range(len(state.players)) if number != seat]
    for _ in range(6):
        a, b = rng.sample(others, 2)
        hands = twin.players[a].hand, twin.players[b].hand
        if not hands[0] or not hands[1]:
            continue
        for hand, other, card in ((*hands, rng.choice(list(hands[0]))), (*hands[::-1], rng.choice(list(hands[1])))):
            hand[card] = hand.get(card, 0) - 1
            other[card] = other.get(card, 0) + 1
            for pile in hands:
                for kind in [kind for kind, number in pile.items() if number == 0]:
                    del pile[kind]
    for track in TRACKS:
        cards = twin.decks[track]
        hidden = [n for n, card in enumerate(cards) if twin.cards[card] not in VP_CARDS]
        for number in others:
            hand = twin.players[number].progress_hand
            for place, card in enumerate(hand):
                if track_of(card) == track and hidden:
                    other = rng.choice(hidden)
                    hand[place], cards[other] = cards[other], hand[place]
        rng.shuffle(cards)
    board = twin.board
    uncharted = [n for n, known in enumerate(board.hex_discovered) if not known]
    contents = [(board.hex_terrain[n], board.hex_number[n]) for n in uncharted]
    rng.shuffle(contents)
    for n, (terrain, number) in zip(uncharted, contents, strict=True):
        board.hex_terrain[n], board.hex_number[n] = terrain, number
    return twin


def differences(a: Any, b: Any, path: str = "view") -> list[str]:
    if isinstance(a, dict) and isinstance(b, dict) and a.keys() == b.keys():
        return [text for key in a for text in differences(a[key], b[key], f"{path}.{key}")]
    if isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        return [text for n, pair in enumerate(zip(a, b, strict=True)) for text in differences(*pair, f"{path}[{n}]")]
    return [] if a == b else [f"{path} changes when only secrets change: {str(a)[:60]} and {str(b)[:60]}"]


def keys(value: Any) -> set[str]:
    if isinstance(value, dict):
        return set(value).union(*(keys(entry) for entry in value.values()))
    return set().union(*(keys(entry) for entry in value)) if isinstance(value, list) else set()


def check_view(state: GameState, seat: int, rng: random.Random) -> list[str]:
    view = project_view(state, seat)
    text = json.dumps(view)
    problems = [f"the view contains {key!r}" for key in keys(view) & FORBIDDEN_KEYS]
    if json.loads(text) != view:
        problems.append("the view changes when it is sent as JSON (a key that is not a text, or a tuple)")
    if sum(view["me"]["hand"].values()) != view["players"][seat]["hand_count"]:
        problems.append("me.hand and players[seat].hand_count are different")
    for name, terrain, known in zip(
        state.topo.hex_ids, state.board.hex_terrain, state.board.hex_discovered, strict=True
    ):
        shown = next(entry for entry in view["board"]["hexes"] if entry["id"] == name)["terrain"]
        if shown != (terrain if known else None):
            problems.append(f"{name} shows {shown}, but it is {terrain if known else 'uncharted'}")
    # A decision can show cards of others on purpose (H-2)
    if not any(decision.seat == seat and decision.answer is None for decision in state.pending):
        problems += differences(view, project_view(change_secrets(state, seat, rng), seat))
    return problems


def check_event(event: Any, seat: int) -> list[str]:
    seen = project_event(event, seat, 1)
    if seen is None:
        return []
    allowed = event.seen_by()
    if (allowed is None or seat in allowed) and set(seen["payload"]) != set(event.to_dict()):
        return [f"seat {seat} should see all of {event.type}"]
    if allowed is not None and seat not in allowed and seen["payload"] != json.loads(json.dumps(event.public())):
        return [f"seat {seat} sees too much of {event.type}: {seen['payload']}"]
    return [] if json.loads(json.dumps(seen)) == seen else [f"{event.type} changes when it is sent as JSON"]


def play(number: int) -> tuple[int, list[str]]:
    rng, seed = random.Random(number), GameRng(seed_from(number))
    players = 3 + number % 4
    seats = [SeatInfo("bot", "easy") for _ in range(players)]
    scenario = load_scenario(MAPS[number % 3] if players <= 4 else LARGE_MAP)
    state, _ = new_game(RulesConfig(**scenario.settings()), scenario, seats, seed_from(number))
    checked, moves = 0, 0
    while state.turn.phase != "GAME_OVER" and state.turn.number <= 60:
        seat, command = choose(state, rng)
        result = handle_command(state, seat, to_command(command), seed)
        if isinstance(result, Rejected):
            break
        state, moves = result.state, moves + 1
        problems = [
            text for event in result.events for other in range(len(seats)) for text in check_event(event, other)
        ]
        if rng.random() < 0.15:
            checked += 1
            problems += check_view(state, rng.randrange(len(seats)), rng)
        if problems:
            return checked, [f"game {number}, move {moves}: {text}" for text in problems[:3]]
    return checked, []


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--games", type=int, default=60)
    args = parser.parse_args()
    with ProcessPoolExecutor() as pool:
        results = list(pool.map(play, range(1, args.games + 1), chunksize=2))
    problems = [text for _, found in results for text in found]
    print("\n".join(problems[:15]))
    print(f"secrets: {sum(count for count, _ in results)} positions checked, {len(problems)} problems")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
