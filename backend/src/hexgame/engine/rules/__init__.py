"""The rule files installed in the engine."""

from hexgame.engine import scoring
from hexgame.engine.context import Rules
from hexgame.engine.rules import (
    barbarians,
    building,
    cards_politics,
    cards_science,
    cards_trade,
    dice,
    improvements,
    knights,
    production,
    progress,
    robber,
    sea,
    setup,
    system,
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
    cards_science.RULES,
    cards_trade.RULES,
    cards_politics.RULES,
    trading.RULES,
    system.RULES,
    scoring.RULES,
)
