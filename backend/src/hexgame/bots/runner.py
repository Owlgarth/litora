"""Ask the right bot for a command, and never get stuck if it fails."""

import random

from hexgame.bots.easy import EasyBot, waits_for
from hexgame.bots.medium import MediumBot
from hexgame.bots.policy import BotInput, BotPolicy, Wish
from hexgame.engine.commands import (
    Command,
    DiscardProgressCard,
    EndTurn,
    PlaceSetupCity,
    PlaceSetupRoute,
    PlaceSetupSettlement,
    ResolveDecision,
    RespondTrade,
    RollDice,
)
from hexgame.engine.constants import CARD_TYPES, COMMODITIES, RESOURCES
from hexgame.engine.state import Topology
from hexgame.engine.view import OpenDecision, View
from hexgame.engine.words import Cards, CardType, Json

OFFERS_PER_TURN = 1  # how many trade offers a bot makes in its turn, if nobody says otherwise
POLICIES: dict[str, BotPolicy] = {"easy": EasyBot(), "medium": MediumBot()}


def seats_to_ask(view: View) -> list[int]:
    """Whose move it is. Everybody with an open decision or an offer to answer, and otherwise the active player."""
    if view["meta"]["phase"] == "GAME_OVER":
        return []
    if view["pending"]:
        return sorted({decision["seat"] for decision in view["pending"]})
    active = view["meta"]["active"]
    waiting = [player["seat"] for player in view["players"] if waits_for(view, player["seat"])]
    return [*(seat for seat in waiting if seat != active), active]


def choose_command(
    difficulty: str, view: View, topo: Topology, seed: str, offers_left: int = 0, wish: Wish | None = None
) -> tuple[Command, str | None]:
    """The command of a bot. If the bot fails, the safe default and what went wrong."""
    try:
        game = BotInput(view, topo, random.Random(seed), offers_left, wish or Wish())
        return POLICIES[difficulty].choose(game), None
    except Exception as problem:
        # The only place where every error is caught: a bot with a mistake must not stop the game of the others.
        return safe_default(view, topo), f"{type(problem).__name__}: {problem}"


def safe_default(view: View, topo: Topology) -> Command:
    """The first thing that is possible, without any thinking."""
    legal, meta = view["legal"], view["meta"]
    if legal["decisions"]:
        decision = legal["decisions"][0]
        return ResolveDecision(decision["id"], _first_answer(view, decision))
    seat = view["me"]["seat"]
    if seat != meta["active"] and (offers := waits_for(view, seat)):
        return RespondTrade(offers[0]["id"], "decline")
    if setup := legal["setup"]:
        if vertices := setup.get("vertices"):
            kind = PlaceSetupSettlement if meta["phase"] == "SETUP_R1" else PlaceSetupCity
            return kind(vertices[0])
        piece, edge = next((piece, edges[0]) for piece, edges in setup.get("edges", {}).items() if edges)
        return PlaceSetupRoute(edge, piece)
    if legal["can_roll"]:
        return RollDice()
    if legal["discardable_progress_cards"]:
        return DiscardProgressCard(legal["discardable_progress_cards"][0])
    return EndTurn()


def _first_cards(pile: Cards, count: int, types: tuple[CardType, ...] = CARD_TYPES) -> Cards:
    result: Cards = {}
    for card in types:
        number = min(pile.get(card, 0), count - sum(result.values()))
        if number:
            result[card] = number
    return result


def _first_answer(view: View, decision: OpenDecision) -> Json:
    """The first possible answer to every kind of decision, or no if a player may say no."""
    data, hand = decision["payload"], view["me"]["hand"]
    match decision["kind"]:
        case "discard_cards" | "give_cards":
            return {"cards": _first_cards(hand, data["count"])}
        case "discard_progress_cards":
            return {"card_ids": [card["card_id"] for card in view["me"]["progress"][: data["count"]]]}
        case "choose_robber_or_pirate":
            return {"target": "robber"}
        case "move_robber" | "move_pirate":
            return {"hex": data["allowed_hexes"][0]}
        case "choose_steal_victim":
            return {"seat": data["candidates"][0]}
        case "choose_free_resource":
            return {"resource": None}
        case "choose_gold_resources":
            return {"resources": _first_cards(view["bank"]["cards"], data["count"], RESOURCES)}
        case "choose_pillaged_city" | "relocate_displaced_knight" | "choose_knight_to_remove":
            return {"vertex": data["options"][0]}
        case "choose_progress_deck":
            return {"track": data["non_empty_decks"][0]}
        case "place_free_route":
            return {"forfeit": True}
        case "give_commodity":
            return {"commodity": next(iter(_first_cards(hand, 1, COMMODITIES)))}
        case "pick_cards_from_hand":
            return {"cards": _first_cards(data["revealed_hand"], data["count"])}
        case "pick_progress_card":
            return {"card_id": None}
        case "place_defected_knight":
            return {"skip": True}
