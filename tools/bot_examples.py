"""Ask each bot what it does in the positions of examples/bots/<level>.yaml. Easy plays without its random mistakes."""

import random
import sys
from pathlib import Path
from typing import Any

import yaml
from examples import build, run_steps

from hexgame.bots.easy import EasyBot
from hexgame.bots.policy import BotInput, BotPolicy, Wish
from hexgame.bots.runner import POLICIES
from hexgame.engine.engine import Rejected, handle_command
from hexgame.engine.projection import project_view
from hexgame.engine.rng import GameRng, seed_from
from hexgame.engine.serialize import to_plain

FOLDER = Path(__file__).parent.parent / "examples" / "bots"


def run(example: dict[str, Any], bot: BotPolicy) -> list[str]:
    seat = example.get("seat", 0)
    state, _, refused = run_steps(build(example.get("given", {})), {"do": [], **example})
    if refused:
        return [f"the example itself is wrong: {refused}"]
    kind, expected = (
        ("resolve_decision", {"payload": example["answers"]})
        if "answers" in example
        else (next(iter(example["does"].items())))
    )
    offers_left = example.get("offers_left", 1)
    wish = Wish(moods=tuple(example.get("moods", ())))
    for number in range(5):
        command = bot.choose(BotInput(project_view(state, seat), state.topo, random.Random(number), offers_left, wish))
        got = to_plain(command)
        if command.kind != kind or any(got[name] != value for name, value in expected.items()):
            return [f"expected {kind} {expected}", f"but it is {command.kind} {got}"]
        result = handle_command(state, seat, command, GameRng(seed_from(1)))
        if isinstance(result, Rejected):
            return [f"right, but the engine refuses it: {result.code} {result.rule}"]
    return []


def main() -> int:
    examples = [
        (file.stem, entry)
        for file in sorted(FOLDER.glob("*.yaml"))
        for entry in yaml.safe_load(file.read_text("utf-8"))
    ]
    wrong = 0
    for level, example in examples:
        try:
            problems = run(example, EasyBot(mistakes=0) if level == "easy" else POLICIES[level])
        except Exception as problem:
            problems = [f"{type(problem).__name__}: {problem}"]
        wrong += bool(problems)
        print(f"{'WRONG' if problems else 'ok   '}  {example['id']}: {example['says']}")
        for text in problems:
            print(f"         {text}")
    print(f"bot examples: {len(examples) - wrong} of {len(examples)} correct")
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
