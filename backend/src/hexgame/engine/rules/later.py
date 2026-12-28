"""Placeholder steps for rules that later phases implement."""

from hexgame.engine.context import Answers, Context, Rules
from hexgame.engine.events import BarbarianAdvanced
from hexgame.engine.words import Json


def robber_seven(_ctx: Context, _data: Json, _answers: Answers) -> None:
    """Resolve a seven when the robber rules arrive."""


def progress_draw(_ctx: Context, _data: Json, _answers: Answers) -> None:
    """Draw a progress card when the progress-card rules arrive."""


def progress_limit(_ctx: Context, _data: Json, _answers: Answers) -> None:
    """Enforce the progress-card limit when the progress-card rules arrive."""


def barbarians_attack(ctx: Context, _data: Json, _answers: Answers) -> None:
    """Return the Raider fleet to the start after its placeholder attack."""
    ctx.emit(BarbarianAdvanced(0))


RULES = Rules(
    steps={
        "robber.seven": robber_seven,
        "progress.draw": progress_draw,
        "progress.limit": progress_limit,
        "barbarians.attack": barbarians_attack,
    }
)
