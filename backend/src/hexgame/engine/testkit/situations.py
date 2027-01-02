"""Prepared positions for testing: "Bo rolled a 7 and I have too many cards".

The testing menu, the pictures and people use the same list. The words of `given` are those of the worked examples
(examples/README.md). Everything after the start runs through the normal rules.
"""

from collections.abc import Iterator
from dataclasses import dataclass, field

from hexgame.engine.commands import Command, DisplaceKnight, ProposeTrade, ResolveDecision, RollDice
from hexgame.engine.constants import DECKS
from hexgame.engine.engine import Rejected, handle_command
from hexgame.engine.rng import GameRng, seed_from
from hexgame.engine.state import GameState
from hexgame.engine.testkit.builder import build
from hexgame.engine.words import EventDie, Json

type Roll = tuple[int, int, EventDie]


@dataclass(frozen=True, slots=True)
class Situation:
    name: str
    group: str
    shows: str  # one sentence: what is special here
    check: str  # what to try and what has to happen
    given: Json = field(default_factory=dict)
    seat: int = 0  # who opens it. Bots play all others
    do: tuple[tuple[int, Command], ...] = ()  # what has already happened, as commands
    rolls: tuple[Roll, ...] = ()  # the next rolls: first those in `do`, then the ones that follow


# Four players in the middle of a game.
BASE: Json = {
    "cities": {0: ["c:0:0:N"], 1: ["c:-1:0:NW"], 2: ["c:2:-2:S"], 3: ["c:-1:2:N"]},
    "settlements": {0: ["c:1:1:N"], 1: ["c:-1:-1:N"], 2: ["c:1:-2:N"], 3: ["c:0:2:N"]},
    "roads": {
        0: ["s:0:0:NE", "s:0:0:E", "s:1:0:SW"],
        1: ["s:-1:0:W", "s:-1:-1:NW"],
        2: ["s:2:-2:SE", "s:1:-2:NW", "s:1:-2:W"],
        3: ["s:-1:2:NE", "s:0:2:NW"],
    },
    "hands": {
        0: {"brick": 1, "wool": 2, "grain": 1, "ore": 1, "cloth": 1},
        1: {"lumber": 2, "grain": 2, "paper": 1},
        2: {"ore": 3, "wool": 1},
        3: {"brick": 2, "grain": 1, "coin": 1},
    },
    "levels": {0: {"trade": 1}, 1: {"science": 1}, 2: {"politics": 2}, 3: {"science": 1}},
    "raiders": 3,
    "turn": {"number": 21, "dice": [3, 5, "science"]},
}
START: Json = {"turn": {"phase": "TURN_START", "number": 21}}
AFTER_ATTACK: Json = {"attacks": 1, "robber": "h:-1:1", "pirate": "h:3:-2"}


def with_base(changes: Json) -> Json:
    """BASE with these changes. Dictionaries with seats are joined, a value of None removes something."""
    result = dict(BASE)
    for word, value in changes.items():
        old = result.get(word)
        if isinstance(value, dict) and isinstance(old, dict) and word != "turn":
            result[word] = {key: entry for key, entry in (old | value).items() if entry is not None}
        else:
            result[word] = value
    return {word: value for word, value in result.items() if value is not None}


RICH: Json = {"brick": 3, "lumber": 3, "wool": 3, "grain": 4, "ore": 4, "paper": 2, "cloth": 3, "coin": 2}
MANY: Json = {"brick": 2, "lumber": 2, "wool": 2, "grain": 2, "ore": 1}

GROUPS = (
    ("setup", "Setup"),
    ("dice", "Dice and cards"),
    ("seven", "A 7"),
    ("wardens", "Wardens"),
    ("raiders", "Raiders"),
    ("building", "Building and sea"),
    ("improvements", "Improvements"),
    ("cards", "Progress cards"),
    ("trading", "Trading"),
    ("end", "End"),
)

SITUATIONS: tuple[Situation, ...] = (
    Situation(
        "setup_first_village",
        "setup",
        "The very first Village of the game.",
        "Free places on the home island are marked. After the Village comes its road.",
        {"turn": {"phase": "SETUP_R1", "number": 0}},
    ),
    Situation(
        "setup_second_city",
        "setup",
        "Round 2: a City, and its cards at the start.",
        "The Chapter says City. After placing it you get 1 resource of each Tile around it.",
        {
            "settlements": {0: ["c:0:0:N"], 1: ["c:-1:0:NW"], 2: ["c:2:-2:S"], 3: ["c:-1:2:N"]},
            "cities": {1: ["c:-1:-1:N"], 2: ["c:1:-2:N"], 3: ["c:0:2:N"]},
            "roads": {
                0: ["s:0:0:NE"],
                1: ["s:-1:0:W", "s:-1:-1:NW"],
                2: ["s:2:-2:SE", "s:1:-2:NW"],
                3: ["s:-1:2:NE", "s:0:2:NW"],
            },
            "turn": {"phase": "SETUP_R2", "number": 0},
        },
    ),
    Situation(
        "big_harvest",
        "dice",
        "The next roll is a 6 and gives many cards.",
        "Roll. Cards fly from the Tiles to several players.",
        with_base(START | {"numbers": {"h:0:0": 6, "h:1:-1": 6}}),
        rolls=((2, 4, "trade"),),
    ),
    Situation(
        "bank_short_one_player",
        "dice",
        "Only you should get Iron, but the bank has just 1.",
        "Roll. You get the last Iron and a message says why it is not more.",
        with_base(
            START
            | {"bank": {"ore": 1}, "cities": {0: ["c:0:0:N", "c:2:0:SE"]}, "roads": {0: BASE["roads"][0] + ["s:2:0:E"]}}
        ),
        rolls=((1, 4, "politics"),),
    ),
    Situation(
        "bank_short_several_players",
        "dice",
        "Several players should get Grain, and the bank has too little.",
        "Roll. Nobody gets Grain, and a message says why.",
        with_base(START | {"bank": {"grain": 1}}),
        rolls=((2, 4, "politics"),),
    ),
    Situation(
        "gold_choice",
        "dice",
        "Your Gold Field gives a card of your choice.",
        "Roll. Choose 1 resource.",
        with_base(
            START
            | {
                "discovered": ["h:-4:1", "h:-4:2"],
                "settlements": {0: ["c:1:1:N", "c:-4:2:S"]},
                "ships": {0: ["s:-4:2:SE"]},
            }
        ),
        rolls=((1, 3, "trade"),),
    ),
    Situation(
        "scholarship_free_resource",
        "dice",
        "You have Scholarship level 3, and the roll gives you nothing.",
        "Roll. Choose a resource, or refuse.",
        with_base(START | {"levels": {0: {"science": 3}}}),
        rolls=((6, 6, "politics"),),
    ),
    Situation(
        "draw_progress_card",
        "dice",
        "The Event die shows your gate.",
        "Roll. You draw a Commerce card, and only you see which one.",
        with_base(START | {"decks": {"trade": ["place_merchant"]}}),
        rolls=((2, 2, "trade"),),
    ),
    Situation(
        "fifth_progress_card",
        "dice",
        "You hold 5 progress cards in your own turn.",
        "End turn is grey. Play or discard a card first.",
        with_base({"progress": {0: ["free_wall", "free_roads", "set_dice", "leader_gifts", "place_merchant"]}}),
    ),
    Situation(
        "seven_before_first_attack",
        "seven",
        "A 7 before the first attack of the Raiders.",
        "Roll. Whoever has more than 7 cards discards, but the Bandit stays away.",
        with_base(START | {"hands": {0: MANY}}),
        rolls=((3, 4, "politics"),),
    ),
    Situation(
        "seven_discard",
        "seven",
        "A 7, and you have 9 cards. A bot has to discard too.",
        "Choose 4 cards and confirm. Everybody sees who still has to choose.",
        with_base(START | AFTER_ATTACK | {"hands": {0: MANY, 2: {"ore": 5, "wool": 4}}}),
        do=((0, RollDice()),),
        rolls=((3, 4, "politics"),),
    ),
    Situation(
        "seven_discard_with_rampart",
        "seven",
        "A 7 with 9 cards and a Rampart. Your limit is 9.",
        "Roll. You keep all cards and move the Bandit.",
        with_base(START | AFTER_ATTACK | {"hands": {0: MANY}, "walls": {0: ["c:0:0:N"]}}),
        rolls=((3, 4, "politics"),),
    ),
    Situation(
        "seven_bandit",
        "seven",
        "A 7, and you choose between Bandit and Corsair.",
        "Take the Bandit. Its own Tile cannot be chosen. Then steal from one of two players.",
        with_base(START | AFTER_ATTACK | {"settlements": {3: ["c:0:2:N", "c:0:-1:N"]}}),
        do=((0, RollDice()),),
        rolls=((3, 4, "politics"),),
    ),
    Situation(
        "seven_corsair",
        "seven",
        "A 7, and an opponent has ships.",
        "Take the Corsair and put it next to the ships. You steal a card.",
        with_base(START | AFTER_ATTACK | {"ships": {1: ["s:-1:-1:W", "s:-2:0:NW"]}}),
        do=((0, RollDice()), (0, ResolveDecision("d:1", {"target": "pirate"}))),
        rolls=((3, 4, "politics"),),
    ),
    Situation(
        "bot_rolls_seven",
        "seven",
        "A bot rolls a 7 in its turn, and you have 9 cards.",
        "Wait for the roll. You discard although it is not your turn.",
        with_base(AFTER_ATTACK | {"hands": {0: MANY}, "turn": {"phase": "TURN_START", "number": 22, "active": 1}}),
        rolls=((3, 4, "politics"),),
    ),
    Situation(
        "warden_can_push",
        "wardens",
        "Your Veteran can push a Militia away.",
        "Choose your Warden, then the red place. The other Warden has to move.",
        with_base({"knights": {0: {"c:0:0:NE": "2 active"}, 1: {"c:0:0:SE": "1 active"}}}),
    ),
    Situation(
        "warden_pushed_away",
        "wardens",
        "A bot pushed your Warden away.",
        "Choose one of the marked places for it.",
        with_base(
            {
                "roads": {
                    0: [*BASE["roads"][0], "s:0:0:NW", "s:-1:0:NE"],
                    1: [*BASE["roads"][1], "s:-1:0:NW"],
                },
                "knights": {0: {"c:-1:0:N": "1 active"}, 1: {"c:-1:0:SW": "2 active"}},
                "turn": {"number": 22, "active": 1},
            }
        ),
        do=((1, DisplaceKnight("v:-2:1:N", "v:-1:0:N")),),
    ),
    Situation(
        "warden_chases_bandit",
        "wardens",
        "The Bandit stands next to your active Warden.",
        "Choose the Warden, then the Bandit, then a new Tile.",
        with_base(AFTER_ATTACK | {"robber": "h:0:0", "knights": {0: {"c:0:0:NE": "1 active"}}}),
    ),
    Situation(
        "warden_chases_corsair",
        "wardens",
        "The Corsair stands next to your active Warden.",
        "Choose the Warden, then the Corsair, then another sea Tile.",
        with_base(
            AFTER_ATTACK
            | {
                "pirate": "h:1:-3",
                "ships": {0: ["s:0:-2:NE"]},
                "roads": {0: BASE["roads"][0]},
                "settlements": {0: ["c:0:-2:N", "c:1:1:N"], 2: None},
                "knights": {0: {"c:0:-2:NE": "1 active"}},
            }
        ),
    ),
    Situation(
        "warden_limits",
        "wardens",
        "Every reason why a Warden cannot do something.",
        "One rests, one was woken in this turn, and the Veteran cannot become a Champion without Statecraft level 3.",
        with_base(
            {
                "hands": {0: RICH},
                "knights": {0: {"c:0:0:NE": "1", "c:0:0:SE": "2 active"}},
                "turn": {"number": 21, "not_ready": ["c:0:0:SE"]},
            }
        ),
    ),
    Situation(
        "raiders_lose_choose_city",
        "raiders",
        "The Raiders win, and you have two Cities.",
        "Roll. Choose the City that becomes a Village.",
        with_base(START | {"raiders": 6, "cities": {0: ["c:0:0:N", "c:1:1:N"]}, "settlements": {0: None}}),
        rolls=((2, 3, "ship"),),
    ),
    Situation(
        "raiders_lose_bot",
        "raiders",
        "The Raiders win, but your Warden protects you.",
        "Roll. Others lose a City, you do not.",
        with_base(START | {"raiders": 6, "knights": {0: {"c:0:0:NE": "1 active"}}}),
        rolls=((2, 3, "ship"),),
    ),
    Situation(
        "raiders_best_defender",
        "raiders",
        "The defenders win, and you gave most.",
        "Roll. You get a Laurel (1 point), and all Wardens rest.",
        with_base(START | {"raiders": 6, "knights": {0: {"c:0:0:NE": "3 active"}, 2: {"c:2:-2:SE": "1 active"}}}),
        rolls=((2, 3, "ship"),),
    ),
    Situation(
        "raiders_tie_choose_deck",
        "raiders",
        "You and a bot defended equally well.",
        "Roll. Choose a deck and draw a card.",
        with_base(START | {"raiders": 6, "knights": {0: {"c:0:0:NE": "2 active"}, 2: {"c:2:-2:SE": "2 active"}}}),
        rolls=((2, 3, "ship"),),
    ),
    Situation(
        "raiders_and_seven",
        "raiders",
        "The attack and a 7 in the same roll.",
        "Roll. First the attack, then discarding, then the Bandit, which is new on the board.",
        with_base(START | {"raiders": 6, "hands": {0: MANY}}),
        rolls=((3, 4, "ship"),),
    ),
    Situation(
        "many_cards",
        "building",
        "You can pay for everything.",
        "Try every purchase. After each one, the cards are gone and the new places are right.",
        with_base({"hands": {0: RICH}, "levels": {0: {"trade": 1, "science": 1}}}),
    ),
    Situation(
        "crowded_board",
        "building",
        "All kinds of pieces at once.",
        "Look only: can you tell every piece, colour and level apart?",
        with_base(
            AFTER_ATTACK
            | {
                "robber": "h:0:1",
                "merchant": [2, "h:1:-1"],
                "walls": {0: ["c:0:0:N"], 1: ["c:-1:0:NW"]},
                "metropolises": {"trade": {"at": "c:0:0:N", "permanent": False}},
                "levels": {0: {"trade": 4}},
                "ships": {1: ["s:-1:-1:W", "s:-2:0:NW"], 2: ["s:1:-2:NE"]},
                "knights": {
                    0: {"c:0:0:NE": "2 active"},
                    1: {"c:-1:0:SW": "1"},
                    2: {"c:2:-2:SE": "3 active"},
                },
                "longest_route": {"holder": None, "lengths": [3, 4, 3, 2]},
            }
        ),
    ),
    Situation(
        "six_players",
        "building",
        "Six players, as many as possible.",
        "Look only: do you see all six at the left, and can you tell their colours apart?",
        with_base(
            {
                "players": 6,
                "config": {"barbarian_first_track_length": 10},
                "raiders": 0,  # five bots roll before I am asked again, and no attack may come in between
                "cities": {4: ["v:2:0:N"], 5: ["v:-2:2:N"]},
                "settlements": {4: ["v:1:2:N"], 5: ["v:0:-2:N"]},
                "roads": {4: ["s:2:0:NE", "s:1:2:NW"], 5: ["s:-2:2:NE", "s:0:-2:NE"]},
                "hands": {4: {"wool": 3, "ore": 2}, 5: {"lumber": 1, "grain": 2}},
                "levels": {4: {"politics": 1}, 5: {"trade": 3}},
            }
        ),
    ),
    Situation(
        "no_pieces_left",
        "building",
        "All your roads are built.",
        "Road is grey and says that there are no more pieces.",
        with_base(
            {
                "hands": {0: RICH},
                "settlements": {0: ["c:1:1:N"], 3: None},
                "roads": {
                    3: ["s:-1:2:NE"],
                    0: [
                        *("s:0:0:NE", "s:0:0:E", "s:0:0:SE", "s:0:0:SW", "s:0:0:W", "s:0:0:NW"),
                        *("s:1:0:SW", "s:1:0:SE", "s:1:0:E", "s:1:0:NE", "s:1:1:SE", "s:1:1:E", "s:1:1:NE"),
                        *("s:0:1:SE", "s:0:1:W"),
                    ],
                },
            }
        ),
    ),
    Situation(
        "ship_can_move",
        "building",
        "You have a line of ships with an open end.",
        "Choose Move ship, the last ship, and a new place. It works once per turn.",
        with_base(
            {
                "settlements": {0: ["c:0:-2:N", "c:1:1:N"], 2: None},
                "ships": {0: ["s:0:-2:NW", "s:0:-2:W"]},
                "roads": {2: ["s:2:-2:SE"]},
            }
        ),
    ),
    Situation(
        "discover_tile",
        "building",
        "Your next ship reaches an Uncharted Tile.",
        "Build a ship to the north-east. The Tile turns around and you get a card.",
        with_base(
            {
                "hands": {0: {"lumber": 3, "wool": 3}},
                "settlements": {0: ["c:2:-1:NE", "c:1:1:N"]},
                "roads": {0: BASE["roads"][0]},
                "ships": {0: ["s:2:-1:E"]},
            }
        ),
    ),
    Situation(
        "first_foreign_island",
        "building",
        "You can build your first Village on another island.",
        "Build it. You get an Explorer's Mark and 2 points in total.",
        with_base(
            {
                "hands": {0: {"brick": 1, "lumber": 1, "wool": 1, "grain": 1}},
                "discovered": ["h:4:-2", "h:4:-1", "h:5:-2"],
                "settlements": {0: ["c:2:-1:NE", "c:1:1:N"]},
                "ships": {0: ["s:3:-2:SE", "s:3:-2:E"]},
            }
        ),
    ),
    Situation(
        "longest_route_changes",
        "building",
        "One more road gives you the Great Road.",
        "Build it. 2 points move from the bot to you, and a message says so.",
        with_base(
            {
                "hands": {0: {"brick": 2, "lumber": 2}},
                "settlements": {0: ["c:1:1:N"], 3: None},
                "roads": {
                    0: ["s:0:0:NE", "s:0:0:E", "s:1:0:SW", "s:0:0:NW", "s:0:0:W"],
                    1: ["s:-1:0:W", "s:-2:0:NW", "s:-2:0:W", "s:-2:0:SW", "s:-2:0:SE"],
                    3: ["s:-1:2:NE"],
                },
                "longest_route": {"holder": 1, "lengths": [5, 5, 3, 1]},
            }
        ),
    ),
    Situation(
        "capital_gained",
        "improvements",
        "The next level of Commerce brings a Capital.",
        "Buy level 4 and choose the City. It gets a crown and 2 points.",
        with_base({"levels": {0: {"trade": 3}}, "hands": {0: {"cloth": 4, "wool": 1}}}),
    ),
    Situation(
        "capital_taken_over",
        "improvements",
        "A bot holds the Capital of Commerce with level 4. You can reach level 5.",
        "Buy it. The crown moves from the bot to your City and stays there for good.",
        with_base(
            {
                "levels": {0: {"trade": 4}, 1: {"trade": 4}},
                "metropolises": {"trade": {"at": "c:-1:0:NW", "permanent": False}},
                "hands": {0: {"cloth": 5}},
            }
        ),
    ),
    Situation(
        "offer_received",
        "trading",
        "A bot's turn, and there is an offer for you.",
        "Accept, decline, or send a counter-offer.",
        with_base({"hands": {1: {"lumber": 3, "grain": 2}}, "turn": {"number": 22, "active": 1}}),
        do=((1, ProposeTrade({"lumber": 1}, {"wool": 1}, [0])),),
    ),
    Situation(
        "offer_too_dear",
        "trading",
        "A bot's turn, and there are two offers for you. You can pay only one of them.",
        "Switch on the refusal of offers that you cannot pay. Only the offer for Fleece stays.",
        with_base({"hands": {1: {"lumber": 3, "grain": 2}}, "turn": {"number": 22, "active": 1}}),
        do=(
            (1, ProposeTrade({"lumber": 1}, {"wool": 1}, [0])),
            (1, ProposeTrade({"grain": 1}, {"coin": 1}, [0])),
        ),
    ),
    Situation(
        "offer_with_counter",
        "trading",
        "Your offer got a counter-offer.",
        "Both offers are visible. Accept the new one.",
        with_base({}),
        do=(
            (0, ProposeTrade({"wool": 1}, {"lumber": 1}, "all")),
            (1, ProposeTrade({"lumber": 1}, {"wool": 2}, "all", "t:1")),
        ),
    ),
    Situation(
        "harbor_rates",
        "trading",
        "You have a harbor for Fleece and one for any card.",
        "The trade table shows 2 for Fleece and 3 for all others.",
        with_base(
            {
                "settlements": {0: ["c:0:-2:N", "c:2:0:NE"], 2: None},
                "roads": {0: ["s:0:0:NE", "s:0:-2:NE", "s:2:0:E"], 2: ["s:2:-2:SE"]},
                "hands": {0: {"wool": 4, "ore": 3, "grain": 3}},
            }
        ),
    ),
    Situation(
        "bot_waits_for_offer",
        "trading",
        "A bot is in its turn.",
        "Open the trade table. The bot waits until you close it or the time is over.",
        with_base({"hands": {0: {"wool": 4}}, "turn": {"number": 22, "active": 1}}),
    ),
    Situation(
        "one_point_before_victory",
        "end",
        "You need 1 more point.",
        "Build the Village. The game ends at once, and the summary opens.",
        with_base(
            {
                "laurels": {0: 11},
                "hands": {0: {"brick": 1, "lumber": 1, "wool": 1, "grain": 1}},
                "roads": {0: BASE["roads"][0] + ["s:1:0:SE", "s:1:0:E"]},
            }
        ),
    ),
    Situation(
        "game_finished",
        "end",
        "The game is over.",
        "The summary shows where everybody's points come from.",
        with_base({"laurels": {0: 13}}),
        do=((0, ProposeTrade({"wool": 1}, {"lumber": 1}, "all")),),
    ),
)


CARD_POSITIONS: dict[str, Json] = {
    "set_dice": START,
    "discount_improvement": {"hands": {0: {"cloth": 1}}},
    "cheap_city": {"hands": {0: {"grain": 1, "ore": 2}}},
    "free_promotions": {"knights": {0: {"c:0:0:NE": "1", "c:0:0:SE": "1"}}},
    "activate_all_knights": {"knights": {0: {"c:0:0:NE": "1", "c:0:0:SE": "1"}}},
    "take_from_leader": {"laurels": {1: 3}, "hands": {1: {"lumber": 3, "grain": 2, "paper": 2}}},
    "leader_gifts": {"laurels": {1: 3, 2: 3}},
    "leaders_discard": {"laurels": {1: 3, 2: 3}, "hands": {1: MANY}},
    "steal_progress_card": {"progress": {0: ["steal_progress_card"], 2: ["free_wall", "place_merchant"]}},
    "force_displace": {"knights": {1: {"c:0:0:SE": "3 active"}}},
    "defect_knight": {"knights": {1: {"c:-1:0:SW": "2 active"}}},
    "robber_tax": AFTER_ATTACK,
    "remove_route": {"roads": {1: ["s:-1:0:W", "s:-1:-1:NW", "s:-2:0:NW"]}},
}


def card_situations() -> Iterator[Situation]:
    for track, deck in DECKS.items():
        for card in deck:
            if card.startswith("vp_"):
                yield Situation(
                    f"card_{card}",
                    "cards",
                    "A card that brings 1 point lies on top of the deck.",
                    "Roll. The card is shown to everybody at once, and you have 1 more point.",
                    with_base(START | {"levels": {0: {track: 1}}, "decks": {track: [card]}}),
                    rolls=((1, 1, track),),
                )
                continue
            position = {"progress": {0: [card]}} | CARD_POSITIONS.get(card, {})
            shows, check = "You hold this card.", "Play it, and compare what happens with the text on the card."
            yield Situation(f"card_{card}", "cards", shows, check, with_base(position))


ALL: dict[str, Situation] = {entry.name: entry for entry in (*SITUATIONS, *card_situations())}


class PreparedRolls:
    """The normal seed, but the next rolls are given."""

    def __init__(self, rolls: tuple[Roll, ...], seed: bytes) -> None:
        self.rolls, self.normal = list(rolls), GameRng(seed)

    def draw(self, stream: str, index: int, n: int) -> int:
        if not stream.startswith("roll:") or not self.rolls:
            return self.normal.draw(stream, index, n)
        marked, plain, event = self.rolls[0]
        if stream == "roll:event":
            self.rolls.pop(0)
            return {"ship": 0, "science": 3, "trade": 4, "politics": 5}[event]
        return (marked if stream == "roll:marked" else plain) - 1


def load(name: str) -> tuple[GameState, list[Roll]]:
    """The position, and the rolls that are still prepared."""
    situation = ALL[name]
    players = situation.given.get("players", 4)
    controllers = ["human" if seat == situation.seat else "bot" for seat in range(players)]
    state = build(situation.given | {"controllers": controllers})
    rng = PreparedRolls(situation.rolls, seed_from(1))
    for seat, command in situation.do:
        result = handle_command(state, seat, command, rng)
        if isinstance(result, Rejected):
            raise ValueError(f"{name}: {command.kind} is refused: {result.code} {result.rule}")
        state = result.state
    return state, rng.rolls
