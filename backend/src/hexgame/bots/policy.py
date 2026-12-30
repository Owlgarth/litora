"""What every bot gets and what it gives back. A bot sees only what a person in its seat would see (G-2)."""

import random
from dataclasses import dataclass
from typing import Protocol

from hexgame.engine.commands import Command
from hexgame.engine.state import Topology
from hexgame.engine.view import View


@dataclass(frozen=True, slots=True)
class BotInput:
    view: View
    topo: Topology  # the shape of the map, which everybody knows
    rng: random.Random  # the bot's own chance. It has nothing to do with the dice
    offers_left: int = 0  # how many trade offers it may still make in this turn


class BotPolicy(Protocol):
    def choose(self, game: BotInput) -> Command:
        """Exactly one command. The bot is asked again after each one, until nobody waits for it any more."""
        ...
