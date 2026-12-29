"""The rule files installed in the engine."""

from hexgame.engine import scoring
from hexgame.engine.context import Rules
from hexgame.engine.rules import (
    barbarians,
    building,
    dice,
    improvements,
    knights,
    production,
    progress,
    robber,
    sea,
    setup,
    trading,
)

RULES: tuple[Rules, ...] = (
    setup.RULES,
    building.RULES,
    sea.RULES,
    improvements.RULES,
    knights.RULES,
    dice.RULES,
    production.RULES,
    robber.RULES,
    barbarians.RULES,
    progress.RULES,
    trading.RULES,
    scoring.RULES,
)
