"""The rule files installed in the engine."""

from hexgame.engine import scoring
from hexgame.engine.context import Rules
from hexgame.engine.rules import building, dice, later, production, robber, setup, trading

RULES: tuple[Rules, ...] = (
    setup.RULES,
    building.RULES,
    dice.RULES,
    production.RULES,
    robber.RULES,
    trading.RULES,
    later.RULES,
    scoring.RULES,
)
