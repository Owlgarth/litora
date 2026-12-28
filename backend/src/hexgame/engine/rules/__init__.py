"""The rule files installed in the engine."""

from hexgame.engine.context import Rules
from hexgame.engine.rules import dice, later, production, setup

RULES: tuple[Rules, ...] = (setup.RULES, dice.RULES, production.RULES, later.RULES)
