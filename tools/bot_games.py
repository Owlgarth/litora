"""Let bots play whole games against each other and report what happened."""

import argparse
import json
import random
import sys
import time
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field
from statistics import median
from typing import Any

from check_secrets import MAPS, change_secrets

from hexgame.bots.runner import choose_command, safe_default, seats_to_ask
from hexgame.engine.commands import ProposeTrade
from hexgame.engine.constants import RESOURCES
from hexgame.engine.engine import Rejected, handle_command
from hexgame.engine.invariants import check_invariants
from hexgame.engine.new_game import new_game
from hexgame.engine.projection import project_view
from hexgame.engine.rng import GameRng, seed_from
from hexgame.engine.scenario import load_scenario
from hexgame.engine.state import GameState, RulesConfig, SeatInfo

LIMIT_MS = 50


@dataclass
class Report:
    problems: list[str] = field(default_factory=list)
    winner: int | None = None
    points: list[int] = field(default_factory=list)
    turns: int = 0
    commands: Counter[str] = field(default_factory=Counter)
    cards: Counter[str] = field(default_factory=Counter)
    events: Counter[str] = field(default_factory=Counter)
    accepted: int = 0
    raiders_won: int = 0
    attacks: int = 0
    times: list[float] = field(default_factory=list)


def random_offer(state: GameState, rng: random.Random) -> ProposeTrade | None:
    """Easy bots do not make offers. The tool does it for them, so that they have something to answer."""
    hand = [card for card in RESOURCES if state.players[state.turn.active].hand.get(card)]
    if not hand:
        return None
    give = rng.choice(hand)
    return ProposeTrade({give: 1}, {rng.choice([card for card in RESOURCES if card != give]): 1})


def play(number: int, args: argparse.Namespace) -> Report:
    rng, seed, report = random.Random(number), GameRng(seed_from(number)), Report()
    scenario = load_scenario(MAPS[number % 3] if args.map == "all" else args.map)
    seats = [SeatInfo("bot", "easy") for _ in range(args.players)]
    names = ("vp_target", "barbarian_track_length", "island_bonus_vp")
    config = RulesConfig(**{name: scenario.data[name] for name in names})
    state, _ = new_game(config, scenario, seats, seed_from(number))
    moves = 0
    while state.turn.phase != "GAME_OVER" and state.turn.number <= args.turns:
        moves += 1
        seat = seats_to_ask(project_view(state, 0))[0]
        view = project_view(state, seat)
        started = time.perf_counter()
        command, error = choose_command("easy", view, scenario.topo, f"{number}|{seat}|{state.seq}")
        report.times.append((time.perf_counter() - started) * 1000)
        text = f"game {number}, move {moves}, seat {seat}"
        if error:
            report.problems.append(f"{text}: the bot failed, the safe default was used: {error}")
        if rng.random() < 0.02:
            twin = project_view(change_secrets(state, seat, rng), seat)
            if not view["legal"]["decisions"] and twin != view:
                report.problems.append(f"{text}: the view contains secrets")
            default = handle_command(state, seat, safe_default(view, scenario.topo), seed)
            if isinstance(default, Rejected):
                report.problems.append(f"{text}: the safe default is refused: {default.code} {default.rule}")
        trade = view["legal"]["trade"]
        if seat == state.turn.active and trade and trade["can_propose"] and rng.random() < 0.05:
            command = random_offer(state, rng) or command
        result = handle_command(state, seat, command, seed)
        if isinstance(result, Rejected):
            report.problems.append(f"{text}: refused with {result.code} {result.rule}: {command}")
            break
        if broken := check_invariants(result.state):
            report.problems.append(f"{text}: {broken[0]}")
            break
        if moves > 60 * (state.turn.number + 10):
            report.problems.append(f"{text}: far too many moves in one turn: {command}")
            break
        report.commands[command.kind] += 1
        for event in result.events:
            report.events[event.type] += 1
            if event.type == "ProgressCardPlayed":
                report.cards[getattr(event, "card_type", "")] += 1
            report.accepted += getattr(event, "response", "") == "accept"
            if event.type == "BarbarianAttackResolved":
                report.attacks += 1
                report.raiders_won += getattr(event, "winner", "") == "barbarians"
        state = result.state
    report.winner, report.turns = state.winner, state.turn.number
    report.points = [player["vp"] for player in project_view(state, 0)["players"]]
    return report


def percent(part: int, whole: int) -> str:
    return f"{100 * part / whole:.0f} %" if whole else "-"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--games", type=int, default=100)
    parser.add_argument("--map", default="all", help="one map, or all three in turns")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--turns", type=int, default=400)
    parser.add_argument("--players", type=int, default=4)
    parser.add_argument("--json", action="store_true", help="also print the points of each game")
    args = parser.parse_args()
    with ProcessPoolExecutor() as pool:
        reports = list(pool.map(play, range(args.seed, args.seed + args.games), [args] * args.games, chunksize=2))
    problems = [text for report in reports for text in report.problems]
    print("\n".join(problems[:15]))
    won = [report for report in reports if report.winner is not None]
    games = len(reports)
    times = sorted(value for report in reports for value in report.times)
    events: Counter[str] = sum((report.events for report in reports), Counter())
    cards: Counter[str] = sum((report.cards for report in reports), Counter())
    lines: list[tuple[str, Any]] = [
        ("finished within the limit", f"{len(won)} of {games} ({percent(len(won), games)})"),
        ("turns until somebody won", f"half of the games within {median([r.turns for r in won]) if won else '-'}"),
        ("wins per seat", [sum(1 for r in won if r.winner == seat) for seat in range(args.players)]),
        ("points of the last player", f"{sum(min(r.points) for r in reports) / games:.1f} on average"),
        (
            "raiders win",
            f"{percent(sum(r.raiders_won for r in reports), sum(r.attacks for r in reports))} of the attacks",
        ),
        ("cards played per game", f"{sum(cards.values()) / games:.1f}, {len(cards)} of 23 kinds"),
        ("offers accepted", f"{sum(r.accepted for r in reports)} of {events['TradeResponded']}"),
        ("time to choose", f"95 % within {times[int(len(times) * 0.95)]:.1f} ms, longest {times[-1]:.0f} ms"),
    ]
    for name in ("SettlementBuilt", "CityBuilt", "CityImproved", "MetropolisAssigned", "RoadBuilt", "ShipBuilt"):
        lines.append((f"{name} per game", f"{events[name] / games:.1f}"))
    for name in ("KnightRecruited", "HexDiscovered", "IslandBonusAwarded", "LongestRouteChanged", "BankTraded"):
        lines.append((f"{name} per game", f"{events[name] / games:.1f}"))
    for name, value in lines:
        print(f"{name:32}{value}")
    if args.json:
        print(json.dumps([report.points for report in reports]))
    if times[int(len(times) * 0.95)] > LIMIT_MS:
        problems.append("too slow")
        print(f"the bot needs more than {LIMIT_MS} ms")
    print(f"{games} games, {len(problems)} problems")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
