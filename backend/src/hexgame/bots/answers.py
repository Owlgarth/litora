"""How a bot answers every kind of decision."""

import random

from hexgame.bots.building import best_route
from hexgame.bots.policy import BotInput
from hexgame.bots.values import (
    Position,
    card_value,
    cheapest,
    dearest,
    pips,
    position_of,
    spot_value,
    vertices_of,
)
from hexgame.engine.constants import CARD_VALUES, COMMODITIES, RESOURCES
from hexgame.engine.view import KnightView, OpenDecision, ProgressCardView
from hexgame.engine.words import Cards, CardType, Json

ALMOST_WON = 3  # points that are missing
PRESSURE = 0.5  # more threat for a player who has to be held back
MOOD = 0.3  # so much less threat from a friend, and so much more from an enemy


def threat(game: Position, seat: int) -> float:
    """How much I want to stop another player: more if they are ahead of me or almost win."""
    ahead = max(0, game.vp(seat) - game.vp(game.seat))
    missing = game.view["meta"]["vp_target"] - game.vp(seat)
    value = 1 + 0.25 * ahead + (1 if missing <= ALMOST_WON else 0) + (PRESSURE if seat == game.pressure else 0)
    mood = game.mood(seat)
    if missing <= ALMOST_WON:
        mood = min(0.0, mood)  # nobody spares a friend who is about to win
    return value * (1 - MOOD * mood)


def robber_value(game: Position, hex: str) -> float:
    """How much the Bandit hurts the others on this hex. Below 0 if it hurts me more."""
    here = game.hexes[hex]
    often = 0 if here["terrain"] in (None, "desert", "sea") else pips(here)
    value = 0.0
    for vertex in vertices_of(game.topo, hex):
        owner = game.buildings.get(vertex)
        if owner is None:
            continue
        cards = often * (2 if vertex in game.cities else 1)
        value += -3 * cards - 1 if owner == game.seat else cards * threat(game, owner) + 1
    return value


def best_robber_hex(game: Position, hexes: list[str], rng: random.Random) -> str:
    """One of the three best hexes by chance, but never one that hurts me more than the others."""
    ranked = sorted(hexes, key=lambda hex: -robber_value(game, hex))
    good = [hex for hex in ranked[:3] if robber_value(game, hex) > 0]
    return rng.choice(good) if good else ranked[0]


def pirate_value(game: Position, hex: str) -> float:
    """How many ships of others lie beside this hex. My own ones count against it."""
    value = 0.0
    for edge in game.topo.hex_edges[game.topo.hex_index[hex]]:
        owner, kind = game.routes.get(game.topo.edge_ids[edge], (None, "road"))
        if owner is not None and kind == "ship":
            value += -3 if owner == game.seat else threat(game, owner)
    return value


def is_good_trade(game: Position, give: Cards, receive: Cards) -> bool:
    """Whether I get at least as much as I give."""
    worth = [sum(card_value(game, card) * number for card, number in cards.items()) for cards in (receive, give)]
    return worth[0] >= worth[1]


def usefulness(card: ProgressCardView) -> int:
    """The place of a progress card in the list from the least to the most useful one."""
    return CARD_VALUES.index(card["card_type"])


def only(pile: Cards, types: tuple[CardType, ...]) -> Cards:
    return {card: pile[card] for card in types if pile.get(card, 0)}


def _knight_at(game: Position, vertex: str) -> KnightView:
    return next(knight for knight in game.view["board"]["knights"] if knight["vertex"] == vertex)


def best_victim(game: Position, candidates: list[int]) -> int:
    """Whom to steal from: a dangerous player with many cards."""
    return max(candidates, key=lambda seat: threat(game, seat) * game.view["players"][seat]["hand_count"])


def answer(bot: BotInput, decision: OpenDecision) -> Json:
    game, rng = position_of(bot.view, bot.topo, bot.wish.pressure_seat, bot.wish.moods), bot.rng
    data = decision["payload"]
    bank = only(bot.view["bank"]["cards"], RESOURCES)
    match decision["kind"]:
        case "discard_cards" | "give_cards":
            return {"cards": cheapest(game, data["count"])}
        case "discard_progress_cards":
            worst = sorted(bot.view["me"]["progress"], key=usefulness)[: data["count"]]
            return {"card_ids": [card["card_id"] for card in worst]}
        case "choose_robber_or_pirate":
            return {"target": "robber"}
        case "move_robber":
            return {"hex": best_robber_hex(game, data["allowed_hexes"], rng)}
        case "move_pirate":
            return {"hex": max(data["allowed_hexes"], key=lambda hex: pirate_value(game, hex))}
        case "choose_steal_victim":
            return {"seat": best_victim(game, data["candidates"])}
        case "choose_free_resource":
            return {"resource": next(iter(dearest(game, 1, bank)), None)}
        case "choose_gold_resources":
            return {"resources": dearest(game, data["count"], bank)}
        case "choose_pillaged_city":
            return {"vertex": min(data["options"], key=lambda vertex: spot_value(game, vertex, city=True))}
        case "choose_progress_deck":
            levels = bot.view["players"][game.seat]["levels"]
            return {"track": max(data["non_empty_decks"], key=lambda track: levels[track])}
        case "relocate_displaced_knight":
            return {"vertex": rng.choice(data["options"])}
        case "place_free_route":
            piece, edge = best_route(game, data["edges"])
            return {"piece": piece, "edge": edge}
        case "give_commodity":
            return {"commodity": next(iter(cheapest(game, 1, only(game.hand, COMMODITIES))))}
        case "pick_cards_from_hand":
            return {"cards": dearest(game, data["count"], data["revealed_hand"])}
        case "pick_progress_card":
            return {"card_id": max(data["revealed_cards"], key=usefulness)["card_id"]}
        case "choose_knight_to_remove":
            knights = [_knight_at(game, vertex) for vertex in data["options"]]
            return {"vertex": min(knights, key=lambda knight: (knight["level"], knight["active"]))["vertex"]}
        case "place_defected_knight":
            return {"vertex": rng.choice(data["options"]), "level": max(data["levels"])}
