"""What emojis tell a bot about the other players: who is friendly, and who is not.

Bots read no text of people, only these emojis on things that have happened. A mood lies between -1 (hostile) and
1 (friendly). It never helps somebody who is ahead, deeds count more than emojis, and a friend of everybody is not worth
much. Otherwise, a player could win by being nice to all bots.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Literal, get_args

from hexgame.engine.words import Json

type Emoji = Literal[
    "deal",
    "heart",
    "cheers",
    "thanks",
    "clap",
    "smile",
    "laugh",
    "wink",
    "cool",
    "wow",
    "think",
    "sad",
    "angry",
    "revenge",
    "swords",
    "devil",
    "watching",
    "down",
]
EMOJIS: tuple[Emoji, ...] = get_args(Emoji.__value__)

# What an emoji says to the player who did something
TONE: dict[Emoji, float] = {
    "deal": 1.0,
    "heart": 1.0,
    "cheers": 0.8,
    "thanks": 0.8,
    "clap": 0.6,
    "smile": 0.6,
    "laugh": 0.0,
    "wink": 0.0,
    "cool": 0.0,
    "wow": 0.0,
    "think": 0.0,
    "sad": -0.2,
    "angry": -0.8,
    "revenge": -1.0,
    "swords": -1.0,
    "devil": -0.7,
    "watching": -0.5,
    "down": -0.6,
}
MOCKERY = -0.6  # laughing about what somebody has lost
MOCKING: tuple[Emoji, ...] = ("laugh", "cool", "clap", "cheers", "heart", "smile", "devil")
ONE = 0.5  # how much of a mood one emoji makes
FADES = 0.85  # what is left of it after a round
CLEAR = 0.3  # from here on, somebody counts as friendly or hostile

ATTACKS = ("CardStolen", "RouteRemoved", "KnightDisplaced")


@dataclass(frozen=True, slots=True)
class Deed:
    """Who has done something, and who has lost by it."""

    turn: int
    doers: frozenset[int]
    hurt: frozenset[int] = frozenset()


@dataclass(frozen=True, slots=True)
class Feeling:
    """An emoji of a player on a deed."""

    seat: int
    emoji: Emoji
    deed: Deed


def deed_of(kind: str, data: Json, turn: int) -> Deed:
    def seats(*names: str) -> frozenset[int]:
        return frozenset(data[name] for name in names if isinstance(data.get(name), int))

    match kind:
        case "CardStolen" | "CardsTransferred" | "MetropolisTransferred":
            return Deed(turn, seats("to_seat"), seats("from_seat"))
        case "RouteRemoved" | "KnightDisplaced":
            return Deed(turn, seats("by_seat"), seats("seat"))
        case "CityPillaged" | "KnightRemoved" | "CardsDiscarded":
            return Deed(turn, frozenset(), seats("seat"))
        case _:
            return Deed(turn, seats("seat", "from_seat", "to_seat", "with_seat", "holder"))


def moods(feelings: Iterable[Feeling], attacks: Iterable[Deed], me: int, turn: int, players: int) -> tuple[float, ...]:
    """How each player seems to feel about me now. My own place is always 0."""
    kind, all_kind, hostile = [0.0] * players, [0.0] * players, [0.0] * players
    last_kind = [-1] * players
    for feeling in feelings:
        seat, deed = feeling.seat, feeling.deed
        weight = ONE * FADES ** (max(0, turn - deed.turn) / players)
        for other in (deed.doers | deed.hurt) - {seat}:
            tone = _tone(feeling, other)
            all_kind[seat] += weight * max(0.0, tone)
            if other == me:
                kind[seat] += weight * max(0.0, tone)
                hostile[seat] += weight * min(0.0, tone)
                if tone > 0:
                    last_kind[seat] = max(last_kind[seat], deed.turn)
    # Everybody's friend is nobody's friend: kindness counts only for the share of it that I get.
    result = [hostile[seat] + (kind[seat] ** 2 / all_kind[seat] if kind[seat] else 0) for seat in range(players)]
    for attack in attacks:
        for seat in attack.doers:
            # Whoever is friendly first and robs me later was only pretending.
            if me in attack.hurt and seat != me and attack.turn >= last_kind[seat]:
                result[seat] = min(0.0, result[seat])
    return tuple(0.0 if seat == me else max(-1.0, min(1.0, mood)) for seat, mood in enumerate(result))


def _tone(feeling: Feeling, me: int) -> float:
    if me in feeling.deed.hurt:
        return MOCKERY if feeling.emoji in MOCKING else 0.0
    return TONE[feeling.emoji] if me in feeling.deed.doers else 0.0


def word(mood: float) -> str:
    return "friendly" if mood >= CLEAR else "hostile" if mood <= -CLEAR else "neutral"
