"""The tutorial: a prepared game in which everything is known before it happens.

The dice, the moves of the bots and the moves of the player stand in one list, from the first roll to the victory. The
server refuses every other move, so the position is always the one that the texts talk about.
"""

from collections.abc import Iterator
from dataclasses import dataclass
from functools import lru_cache
from typing import cast

from sqlalchemy.ext.asyncio import AsyncSession

from hexgame.db.tables import Game, User
from hexgame.engine.commands import (
    ActivateKnight,
    BankTrade,
    BuildCity,
    BuildCityWall,
    BuildRoad,
    BuildSettlement,
    BuildShip,
    ChaseRobber,
    Command,
    ConfirmTrade,
    EndTurn,
    ImproveCity,
    PlayProgressCard,
    ProposeTrade,
    RecruitKnight,
    ResolveDecision,
    RespondTrade,
    RollDice,
)
from hexgame.engine.engine import Rejected, handle_command
from hexgame.engine.rng import seed_from
from hexgame.engine.serialize import to_plain
from hexgame.engine.state import GameState
from hexgame.engine.testkit.builder import build, place
from hexgame.engine.testkit.situations import PreparedRolls, Roll
from hexgame.engine.words import Json
from hexgame.services import lobby, testing

YOU, BO, NILS = 0, 1, 2
SEED = seed_from(38)  # decides which cards are stolen: Bo gets Fleece, and you get Silk


@dataclass(frozen=True, slots=True)
class Read:
    """Something to read. The game waits, and the page goes on after a tap."""

    lesson: str


@dataclass(frozen=True, slots=True)
class Do:
    """The one move that is possible now. A move of the player needs the name of the lesson that explains it."""

    seat: int
    command: Command
    lesson: str = ""


@dataclass(frozen=True, slots=True)
class Lesson:
    """What the page explains while the last event of the game has this number."""

    name: str
    seq: int
    command: Json | None  # what the player has to do. None: only to read


# You have two Cities in the north and two Villages in the south-east. Bo sits in the west and has the Great Road, Nils
# sits in the south. The Raiders need two more steps.
POSITION: Json = {
    "players": 3,
    "terrains": {"h:4:-2": "pasture", "h:4:-1": "desert"},
    "numbers": {"h:4:-2": 5, "h:4:-1": None},
    "cities": {YOU: ["c:0:0:N", "c:2:-2:S"], BO: ["c:-1:0:NW"], NILS: ["c:-1:2:N"]},
    "settlements": {YOU: ["c:1:0:S", "c:2:0:SE"], BO: ["c:-1:-1:N", "c:-1:1:SW"], NILS: ["c:0:2:SE"]},
    "roads": {
        YOU: ["s:1:-1:SW", "s:1:-1:SE", "s:1:-1:E", "s:2:-1:NW", "s:1:0:SE", "s:2:0:SE"],
        BO: ["s:-1:-1:NW", "s:-1:-1:W", "s:-2:0:NE", "s:-1:0:W", "s:-1:0:SW", "s:-1:1:W", "s:-1:1:SW"],
        NILS: ["s:-1:2:NE", "s:0:2:NW", "s:0:2:NE", "s:0:2:E"],
    },
    "knights": {YOU: {"c:1:0:N": "2 active"}, BO: {"c:-1:0:SW": "1 active"}, NILS: {"c:0:2:N": "1 active"}},
    "longest_route": {"holder": BO, "lengths": [4, 7, 4]},
    "hands": {
        YOU: {"lumber": 6, "wool": 2, "grain": 3, "ore": 3, "cloth": 1},
        BO: {"brick": 2, "cloth": 2, "lumber": 1},
        NILS: {"brick": 1, "lumber": 1, "ore": 5, "paper": 2, "grain": 1},
    },
    "levels": {YOU: {"trade": 2}, BO: {"science": 1}, NILS: {"politics": 1}},
    "progress": {YOU: ["activate_all_knights", "free_roads"]},
    "vp_cards": {YOU: ["vp_science"], NILS: ["vp_politics"]},
    "decks": {"trade": ["place_merchant"]},
    "raiders": 5,
    "turn": {"phase": "TURN_START", "number": 19},
}

ROLLS: tuple[Roll, ...] = (
    (3, 6, "trade"),
    (4, 2, "ship"),
    (5, 6, "politics"),
    (2, 6, "ship"),
    (4, 3, "science"),
    (6, 5, "science"),
    (1, 3, "politics"),
)


def _script(position: GameState) -> tuple[Read | Do, ...]:
    def card(kind: str) -> str:
        """Its ID. The card that you draw lies on top of its deck."""
        mine = position.players[YOU].progress_hand
        return next(name for name in [*mine, position.decks["trade"][0]] if position.cards[name] == kind)

    return (
        # Your first turn: build, explore and get ready for the Raiders
        *(Read(name) for name in ("welcome", "map", "players", "hand", "raiders")),
        Do(YOU, RollDice(), "roll"),
        *(Read(name) for name in ("dice", "event_die")),
        Do(YOU, BuildRoad(place("s:2:-1:NE")), "road"),
        Do(YOU, BuildSettlement(place("c:2:-1:NE")), "village"),
        Do(YOU, BuildShip(place("s:3:-1:NW")), "ship"),
        Do(YOU, BuildCity(place("c:1:0:S")), "city"),
        Do(YOU, RecruitKnight(place("c:1:0:SE")), "recruit"),
        Do(YOU, BankTrade({"lumber": 3}, {"grain": 1}), "harbor"),
        Do(YOU, ActivateKnight(place("c:1:0:SE")), "wake"),
        Do(YOU, EndTurn(), "end_turn"),
        # Bo and Nils
        Do(BO, RollDice()),
        Do(BO, ProposeTrade({"brick": 2}, {"grain": 1}, [YOU])),
        Do(YOU, RespondTrade("t:1", "accept"), "offer"),
        Do(BO, ConfirmTrade("t:1", YOU)),
        Do(BO, EndTurn()),
        Do(NILS, RollDice()),
        Do(NILS, BuildRoad(place("s:0:2:SE"))),
        Do(NILS, EndTurn()),
        # Your second turn: the attack, and what comes after it
        Do(YOU, RollDice(), "roll_attack"),
        Read("attack"),
        Do(YOU, PlayProgressCard(card("activate_all_knights")), "rally"),
        Do(YOU, BuildCityWall(place("c:0:0:N")), "rampart"),
        Do(YOU, ImproveCity("trade"), "improve"),
        Do(YOU, PlayProgressCard(card("place_merchant"), {"hex": "h:1:1"}), "trader"),
        Do(YOU, EndTurn(), "end_turn_2"),
        # Bo rolls a 7
        Do(BO, RollDice()),
        Do(NILS, ResolveDecision("d:1", {"cards": {"ore": 3, "paper": 1, "grain": 1}})),
        Do(BO, ResolveDecision("d:2", {"target": "robber"})),
        Do(BO, ResolveDecision("d:3", {"hex": "h:1:-1"})),
        Do(BO, EndTurn()),
        Do(NILS, RollDice()),
        Do(NILS, EndTurn()),
        # Your third turn: the way to 15 points
        Read("seven"),
        Do(YOU, RollDice(), "roll_last"),
        Do(YOU, ChaseRobber(place("c:1:0:N"), "h:-1:-1"), "chase"),
        Do(YOU, BankTrade({"coin": 2}, {"cloth": 1}), "ability"),
        Do(YOU, ImproveCity("trade", place("c:0:0:N")), "capital"),
        Do(YOU, PlayProgressCard(card("free_roads")), "free_roads"),
        Do(YOU, ResolveDecision("d:6", {"edge": place("s:0:0:NW"), "piece": "road"}), "free_road_1"),
        Do(YOU, ResolveDecision("d:7", {"edge": place("s:0:0:W"), "piece": "road"}), "free_road_2"),
        Read("victory"),
    )


class Script:
    """The list, played once from the beginning to the end with the rules of the game."""

    def __init__(self) -> None:
        controllers = ["human" if seat == YOU else "bot" for seat in range(POSITION["players"])]
        self.position = build(POSITION | {"controllers": controllers})
        self.moves: list[Do] = []
        self.lessons: list[Lesson] = []
        self.states = list(self._play())  # after each move. The first one is the position

    def _play(self) -> Iterator[GameState]:
        state, rng = self.position, PreparedRolls(ROLLS, SEED)
        # The first event of a game puts the position on the board.
        state.seq = 1
        yield state
        for entry in _script(self.position):
            if isinstance(entry, Read):
                self.lessons.append(Lesson(entry.lesson, state.seq, None))
                continue
            command: Json = {"kind": entry.command.kind, **cast(Json, to_plain(entry.command))}
            if entry.lesson:
                self.lessons.append(Lesson(entry.lesson, state.seq, command))
            result = handle_command(state, entry.seat, entry.command, rng)
            if isinstance(result, Rejected):
                raise ValueError(f"move {len(self.moves) + 1}, {command}: {result.code} {result.rule} {result.details}")
            self.moves.append(entry)
            state = result.state
            yield state

    def move_at(self, step: int) -> Do | None:
        """The move that comes after this step of the game."""
        return self.moves[step] if step < len(self.moves) else None

    def allows(self, step: int, seat: int, command: Command) -> bool:
        move = self.move_at(step)
        return move is not None and move.seat == seat and move.command == command

    def bot_at(self, step: int) -> int | None:
        """The bot whose move it is. None: the game waits for the player."""
        move = self.move_at(step)
        return move.seat if move and move.seat != YOU else None

    def rolls_from(self, state: GameState) -> tuple[Roll, ...]:
        return ROLLS[state.counters.get("roll", 0) :]


@lru_cache
def script() -> Script:
    return Script()


async def create(db: AsyncSession, user: User) -> tuple[Game, lobby.Seats]:
    """A new game at the first lesson."""
    return await testing.open_position(
        db, user, YOU, lobby.TUTORIAL, script().position, scenario_id=lobby.TUTORIAL, is_test=False, seed=SEED
    )
