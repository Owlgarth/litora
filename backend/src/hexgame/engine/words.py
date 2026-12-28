"""The words of the game, as the code uses them. The names players see are in docs/rules/00-glossary.md."""

from enum import StrEnum
from typing import Any, Literal

type Json = dict[str, Any]  # data that is saved or sent as JSON

type Terrain = Literal["hills", "forest", "pasture", "fields", "mountains", "desert", "gold", "sea"]
type CardType = Literal["brick", "lumber", "wool", "grain", "ore", "paper", "cloth", "coin"]
type Track = Literal["science", "trade", "politics"]
type HarborType = Literal["generic", "brick", "lumber", "wool", "grain", "ore"]
type RouteKind = Literal["road", "ship"]
type BuildingKind = Literal["settlement", "city"]
type PieceKind = Literal["road", "ship", "settlement", "city", "city_wall", "knight_1", "knight_2", "knight_3"]
type EventDie = Literal["ship", "science", "trade", "politics"]
type Controller = Literal["human", "bot"]
type Phase = Literal[
    "SETUP_R1", "SETUP_R2", "TURN_START", "ROLL_RESOLUTION", "PRODUCTION", "SEVEN", "ACTION", "GAME_OVER"
]
type Cards = dict[CardType, int]  # never contains an entry of 0

type DecisionKind = Literal[
    "discard_cards",
    "discard_progress_cards",
    "move_robber",
    "choose_robber_or_pirate",
    "move_pirate",
    "choose_steal_victim",
    "choose_free_resource",
    "choose_gold_resources",
    "choose_pillaged_city",
    "choose_progress_deck",
    "relocate_displaced_knight",
    "place_free_route",
    "give_commodity",
    "pick_cards_from_hand",
    "pick_progress_card",
    "choose_knight_to_remove",
    "place_defected_knight",
    "give_cards",
]


class ErrorCode(StrEnum):
    GAME_OVER = "GAME_OVER"
    DECISION_PENDING = "DECISION_PENDING"
    UNKNOWN_DECISION = "UNKNOWN_DECISION"
    NOT_YOUR_TURN = "NOT_YOUR_TURN"
    WRONG_PHASE = "WRONG_PHASE"
    INVALID_PARAMS = "INVALID_PARAMS"
    NO_PIECES_LEFT = "NO_PIECES_LEFT"
    LIMIT_REACHED = "LIMIT_REACHED"
    ILLEGAL_PLACEMENT = "ILLEGAL_PLACEMENT"
    INSUFFICIENT_RESOURCES = "INSUFFICIENT_RESOURCES"
    CARD_NOT_PLAYABLE = "CARD_NOT_PLAYABLE"
    TRADE_NO_LONGER_VALID = "TRADE_NO_LONGER_VALID"
