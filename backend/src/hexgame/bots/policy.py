"""What every bot gets and what it gives back. A bot sees only what a person in its seat would see (G-2)."""

import random
from dataclasses import dataclass
from typing import Literal, Protocol

from hexgame.engine.commands import Command
from hexgame.engine.state import Topology
from hexgame.engine.view import View

type Focus = Literal["expand", "cities", "science", "trade", "politics", "knights", "route", "sea", "none"]


@dataclass(frozen=True, slots=True)
class Wish:
    """What somebody else wants a bot to do. The bot keeps nothing in mind, so it gets this again each time."""

    plan: str = ""  # the key of a goal. It leads until its first own purchase
    focus: Focus = "none"  # goals of this kind count more
    pressure_seat: int | None = None  # a player who has to be held back
    moods: tuple[float, ...] = ()  # how each player seems to feel about this bot. Empty: nothing is known


@dataclass(frozen=True, slots=True)
class BotInput:
    view: View
    topo: Topology  # the shape of the map, which everybody knows
    rng: random.Random  # the bot's own chance. It has nothing to do with the dice
    offers_left: int = 0  # how many trade offers it may still make in this turn
    wish: Wish = Wish()


class BotPolicy(Protocol):
    def choose(self, game: BotInput) -> Command:
        """Exactly one command. The bot is asked again after each one, until nobody waits for it any more."""
        ...
