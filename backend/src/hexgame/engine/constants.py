"""All numbers of the game. No other file repeats them (BLD-04)."""

from hexgame.engine.words import Cards, CardType, EventDie, PieceKind, Terrain, Track

RESOURCES: tuple[CardType, ...] = ("brick", "lumber", "wool", "grain", "ore")
COMMODITIES: tuple[CardType, ...] = ("paper", "cloth", "coin")
CARD_TYPES: tuple[CardType, ...] = RESOURCES + COMMODITIES
TRACKS: tuple[Track, ...] = ("science", "trade", "politics")


def cards_in_game(players: int) -> Cards:
    """How many cards of each type the bank has at the start (CMP-13, CMP-14)."""
    resources, commodities = (19, 12) if players <= 4 else (24, 18)
    return {card: resources if card in RESOURCES else commodities for card in CARD_TYPES}


# CMP-30 to CMP-36
SUPPLY: dict[PieceKind, int] = {
    "road": 15,
    "ship": 15,
    "settlement": 5,
    "city": 4,
    "city_wall": 3,
    "knight_1": 2,
    "knight_2": 2,
    "knight_3": 2,
}

# PRD-02, PRD-03: what a building gets from a producing Tile. Gold is not here: the player chooses (SEA-15).
SETTLEMENT_GETS: dict[Terrain, Cards] = {
    "hills": {"brick": 1},
    "forest": {"lumber": 1},
    "pasture": {"wool": 1},
    "fields": {"grain": 1},
    "mountains": {"ore": 1},
}
CITY_GETS: dict[Terrain, Cards] = {
    "hills": {"brick": 2},
    "forest": {"lumber": 1, "paper": 1},
    "pasture": {"wool": 1, "cloth": 1},
    "fields": {"grain": 2},
    "mountains": {"ore": 1, "coin": 1},
}

# BLD-01a to BLD-01h
COST_ROAD: Cards = {"brick": 1, "lumber": 1}
COST_SHIP: Cards = {"lumber": 1, "wool": 1}
COST_SETTLEMENT: Cards = {"brick": 1, "lumber": 1, "wool": 1, "grain": 1}
COST_CITY: Cards = {"grain": 2, "ore": 3}
COST_CHEAP_CITY: Cards = {"grain": 1, "ore": 2}  # card cheap_city
COST_CITY_WALL: Cards = {"brick": 2}
COST_RECRUIT: Cards = {"wool": 1, "ore": 1}
COST_PROMOTE: Cards = {"wool": 1, "ore": 1}
COST_ACTIVATE: Cards = {"grain": 1}

# CIT-01: the commodity that pays for each track. Level k costs k of it (BLD-01i).
TRACK_COMMODITY: dict[Track, CardType] = {"science": "paper", "trade": "cloth", "politics": "coin"}
MAX_LEVEL = 5
ABILITY_LEVEL = 3
METROPOLIS_LEVEL = 4
PERMANENT_LEVEL = 5

EVENT_DIE: tuple[EventDie, ...] = ("ship", "ship", "ship", "science", "trade", "politics")
PIPS: dict[int, int] = {2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1}
NUMBERS_NOT_SWAPPED = (2, 6, 8, 12)  # card swap_numbers

HAND_LIMIT = 7  # ROB-02
HAND_LIMIT_PER_WALL = 2
PROGRESS_HAND_LIMIT = 4  # DIC-07
LONGEST_ROUTE_MINIMUM = 5  # LR-04

VP_SETTLEMENT = 1
VP_CITY = 2
VP_METROPOLIS = 2
VP_LONGEST_ROUTE = 2
VP_MERCHANT = 1

# PC-01 and the headings of docs/rules/05-progress-cards.md
DECKS: dict[Track, dict[str, int]] = {
    "science": {
        "set_dice": 2,
        "discount_improvement": 2,
        "free_wall": 1,
        "swap_numbers": 2,
        "grain_harvest": 2,
        "cheap_city": 2,
        "ore_harvest": 2,
        "vp_science": 1,
        "free_roads": 2,
        "free_promotions": 2,
    },
    "trade": {
        "commodity_exchange": 2,
        "take_from_leader": 2,
        "place_merchant": 6,
        "trade_rate_boost": 2,
        "take_resource_type": 4,
        "take_commodity_type": 2,
    },
    "politics": {
        "remove_route": 2,
        "steal_progress_card": 3,
        "activate_all_knights": 2,
        "force_displace": 2,
        "robber_tax": 2,
        "vp_politics": 1,
        "defect_knight": 2,
        "leader_gifts": 2,
        "leaders_discard": 2,
    },
}
VP_CARDS = ("vp_science", "vp_politics")


def card_ids(track: Track) -> dict[str, str]:
    """The ID of every card of a deck and its type: pc_science_01 is a set_dice (PC-01)."""
    types = [card for card, count in DECKS[track].items() for _ in range(count)]
    return {f"pc_{track}_{number:02}": card for number, card in enumerate(types, start=1)}


def track_of(card_id: str) -> Track:
    return next(track for track in TRACKS if card_id.startswith(f"pc_{track}_"))


# TRN-11: when the time of a turn is over, cards over the limit are discarded in this order.
CARD_VALUES = (
    "free_wall",
    "commodity_exchange",
    "swap_numbers",
    "remove_route",
    "trade_rate_boost",
    "leaders_discard",
    "robber_tax",
    "force_displace",
    "activate_all_knights",
    "grain_harvest",
    "ore_harvest",
    "set_dice",
    "leader_gifts",
    "discount_improvement",
    "free_promotions",
    "defect_knight",
    "steal_progress_card",
    "take_commodity_type",
    "take_from_leader",
    "free_roads",
    "place_merchant",
    "cheap_city",
    "take_resource_type",
)
