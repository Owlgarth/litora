"""The Medium bot. It compares everything it could buy, also what it cannot pay yet, and saves for the best of it."""

import random
from dataclasses import replace

from hexgame.bots.answers import answer, robber_value, usefulness
from hexgame.bots.building import setup_road
from hexgame.bots.easy import ALMOST_WON, play_card, waits_for
from hexgame.bots.goals import WORTH, Goal, Outlook, all_goals, cheap_city, minus, plus
from hexgame.bots.moods import CLEAR
from hexgame.bots.policy import BotInput
from hexgame.bots.values import Position, hexes_at, position_of, vertices_of, yields
from hexgame.engine.commands import (
    BankTrade,
    ChaseRobber,
    Command,
    CommodityExchangeOffer,
    ConfirmTrade,
    DiscardProgressCard,
    EndTurn,
    PlaceSetupCity,
    PlaceSetupRoute,
    PlaceSetupSettlement,
    ProposeTrade,
    ResolveDecision,
    RespondTrade,
    RollDice,
)
from hexgame.engine.constants import (
    CARD_TYPES,
    COMMODITIES,
    COST_CHEAP_CITY,
    COST_CITY,
    COST_SETTLEMENT,
    MAX_LEVEL,
    RESOURCES,
    TRACK_COMMODITY,
)
from hexgame.engine.view import KnightActions, OfferView, OpenDecision, SetupActions
from hexgame.engine.words import Cards, CardType, Json

MAY_COST = 0.35  # so many rounds later may the first goal come because of something else
BETTER = 0.01  # so much a trade has to improve my hand
KINDNESS = 1.0  # how much a mood changes that, and how many points it is worth when two want the same trade
# The setup: for each kind of card, at a harbor, and for a commodity from the first city
KIND, HARBOR, COMMODITY = 0.12, 0.05, 0.1
# What stays longest when cards have to go: a city, and a little of everything else
KEEP: dict[CardType, int] = dict.fromkeys(RESOURCES, 1) | dict.fromkeys(COMMODITIES, 3) | {"grain": 2, "ore": 3}


class MediumBot:
    """No chance and no memory: with the same position, it always does the same."""

    def choose(self, game: BotInput) -> Command:
        view, legal = game.view, game.view["legal"]
        position = position_of(view, game.topo, game.wish.pressure_seat, game.wish.moods)
        look = Outlook(position, game.wish.focus)
        if legal["decisions"]:
            decision = legal["decisions"][0]
            return ResolveDecision(decision["id"], _answer(replace(game, rng=random.Random(0)), position, decision))
        if offers := waits_for(view, position.seat):
            return respond(look, offers[0])
        if legal["setup"]:
            return _set_up(look, legal["setup"])
        if card := card_to_play(position):
            return card
        if legal["can_roll"]:
            return RollDice()
        if "build" in legal:
            return act(look, game.offers_left, game.wish.plan)
        return EndTurn()


def card_to_play(game: Position) -> Command | None:
    """A card that comes before everything else. The cheap city is not one of them: it is a goal, with its own price."""
    return play_card(game, but="cheap_city")


def setup_value(look: Outlook, vertex: str) -> float:
    """Many cards, and with my other building as many kinds of them as possible."""
    game, first = look.game, look.game.view["meta"]["phase"] == "SETUP_R1"
    here = {card for hex in hexes_at(game.topo, vertex) for card in yields(game.hexes[hex]["terrain"], city=not first)}
    kinds = here | {card for card, number in game.my_income.items() if number}
    result = look.spot_flow(vertex, city=not first) + KIND * len(kinds)
    result += HARBOR if vertex in game.harbor_vertices else 0
    if not first:
        result += COMMODITY if here & set(COMMODITIES) else 0
        result += (0.15 if "ore" in kinds else 0) + (0.2 if "grain" in kinds else 0)
    return result


def _set_up(look: Outlook, setup: SetupActions) -> Command:
    vertices = setup.get("vertices")
    if not vertices:
        piece, edge = setup_road(look.game, setup["edges"])
        return PlaceSetupRoute(edge, piece)
    return setup_command(look, max(vertices, key=lambda vertex: setup_value(look, vertex)))


def setup_command(look: Outlook, vertex: str) -> Command:
    first = look.game.view["meta"]["phase"] == "SETUP_R1"
    return PlaceSetupSettlement(vertex) if first else PlaceSetupCity(vertex)


def act(look: Outlook, offers_left: int, plan: str = "") -> Command:
    """One command of the action phase. Everything here costs something, so the turn always ends.

    `plan` is the key of a goal that somebody else has chosen. If it is not possible, the best one leads.
    """
    game, legal = look.game, look.game.view["legal"]
    if chase := _chase_robber(game, legal["knights"]):
        return chase
    resources = [card for card in RESOURCES if game.hand.get(card, 0)]
    if resources and (seats := legal.get("exchange_targets")):
        return CommodityExchangeOffer(seats[0], max(resources, key=lambda card: game.hand[card]))
    goals = all_goals(look)
    if plan:
        goals.sort(key=lambda goal: (not look.wins_now(goal), goal.key != plan))
    if goals:
        first = goals[0]
        offer = _offer(look, first) if offers_left > 0 else None
        if command := _confirm(look, first) or offer or _step(look, first, keep=first.cost):
            return command
    for goal in goals[1:]:
        if command := _on_the_side(look, goals[0], goal):
            return command
    if legal["discardable_progress_cards"]:
        return DiscardProgressCard(min(game.view["me"]["progress"], key=usefulness)["card_id"])
    return EndTurn()


def _offer(look: Outlook, goal: Goal) -> Command | None:
    """One card for one card, if only one is missing for the next step."""
    game, trade = look.game, look.game.view["legal"]["trade"]
    missing = missing_cards(game.hand, goal.step_cost)
    if not trade or not trade["can_propose"] or sum(missing.values()) != 1:
        return None
    want = next(iter(missing))
    asked = [offer for offer in game.view["offers"] if offer["seat"] == game.seat and want in offer["receive"]]
    refused = {card for offer in asked for card in offer["give"]}
    spare = {
        card: game.hand.get(card, 0) - goal.cost.get(card, 0) - WORTH[card]
        for card in CARD_TYPES  # not in the order of the hand: a restart can change it
        if game.hand.get(card, 0) > goal.cost.get(card, 0) and card not in refused
    }
    seats = [seat for seat in game.others if game.view["players"][seat]["hand_count"] and may_help(game, seat)]
    # Offers go to everybody who is not hostile. If all are, it is still better to ask.
    seats = [seat for seat in seats if game.mood(seat) > -CLEAR] or seats
    if not spare or not seats:
        return None
    return ProposeTrade({max(spare, key=lambda card: spare[card]): 1}, {want: 1}, seats)


def may_help(game: Position, seat: int) -> bool:
    """No trade with somebody who almost wins."""
    return game.view["meta"]["vp_target"] - game.vp(seat) > ALMOST_WON


def _confirm(look: Outlook, goal: Goal) -> Command | None:
    """Somebody has accepted, and the trade still helps the goal. The one with the fewest points gets it."""
    game = look.game
    missing, spare = missing_cards(game.hand, goal.cost), minus(game.hand, goal.cost)
    for offer in game.view["offers"]:
        if offer["seat"] != game.seat or not offer["accepted"]:
            continue
        if missing.keys() & offer["receive"].keys() and not missing_cards(spare, offer["give"]):
            return ConfirmTrade(
                offer["id"], min(offer["accepted"], key=lambda seat: game.vp(seat) - KINDNESS * game.mood(seat))
            )
    return None


def respond(look: Outlook, offer: OfferView) -> Command:
    """Yes only to what brings me closer to something. `receive` is what the other one gets."""
    game, hand = look.game, look.game.hand
    good = False
    if may_help(game, offer["seat"]) and not missing_cards(hand, offer["receive"]):
        after = plus(minus(hand, offer["receive"]), offer["give"])
        enough = BETTER * (1 - KINDNESS * game.mood(offer["seat"]))
        good = hand_value(look, after) > hand_value(look, hand) + enough
    return RespondTrade(offer["id"], "accept" if good else "decline")


def hand_value(look: Outlook, hand: Cards) -> float:
    """How close these cards are to everything that I could buy."""
    game = look.game
    me = game.view["players"][game.seat]
    costs: list[Cards] = [COST_SETTLEMENT]
    if me["supply"]["city"] and set(game.my_buildings) - game.cities:
        costs.append(COST_CHEAP_CITY if cheap_city(game) else COST_CITY)
    if set(game.my_buildings) & game.cities:
        costs += [{TRACK_COMMODITY[track]: level + 1} for track, level in me["levels"].items() if level < MAX_LEVEL]
    near = sum(1 / (1 + look.eta(cost, hand)) ** 2 for cost in costs)
    return near + 0.02 * sum(WORTH[card] * number for card, number in hand.items())


def missing_cards(hand: Cards, cost: Cards) -> Cards:
    return {card: number - hand.get(card, 0) for card, number in cost.items() if number > hand.get(card, 0)}


def _chase_robber(game: Position, knights: KnightActions) -> Command | None:
    """Send the Bandit away if it stands next to one of my buildings."""
    robber = game.view["board"]["robber"]
    if robber is None or not knights["chase_robber"]:
        return None
    if not any(game.buildings.get(vertex) == game.seat for vertex in vertices_of(game.topo, robber)):
        return None
    return ChaseRobber(
        knights["chase_robber"][0], max(knights["robber_hexes"], key=lambda hex: robber_value(game, hex))
    )


def _on_the_side(look: Outlook, first: Goal, goal: Goal) -> Command | None:
    """Something else, if the first goal does not come much later because of it, or if I have too many cards."""
    game, me = look.game, look.game.view["players"][look.game.seat]
    too_many = max(0, me["hand_count"] - me["hand_limit"])
    command = _step(look, goal, keep=first.cost)
    if command is None or (isinstance(command, BankTrade) and not too_many):
        return None
    if isinstance(command, BankTrade):
        left = minus(minus(game.hand, command.give), {card: -number for card, number in command.receive.items()})
    else:
        left = minus(game.hand, goal.step_cost)
    later = look.eta(first.cost, left) - look.eta(first.cost, game.hand)
    return command if later <= MAY_COST + 2 * too_many else None


def _step(look: Outlook, goal: Goal, keep: Cards) -> Command | None:
    """The first step itself, or one trade with the bank if the step is certain after some trades."""
    hand, cost, rates = look.game.hand, goal.step_cost, look.rates
    missing = missing_cards(hand, cost)
    if not missing:
        return goal.command
    bank = look.game.view["bank"]["cards"]
    if any(bank.get(card, 0) < number for card, number in missing.items()):
        return None
    packages = {card: (hand.get(card, 0) - cost.get(card, 0)) // rates[card] for card in CARD_TYPES}
    usable = [card for card in CARD_TYPES if card not in missing and packages[card] > 0]
    if sum(packages[card] for card in usable) < sum(missing.values()):
        return None

    def price(card: CardType) -> tuple[bool, float]:
        """Cards that I want to keep only if there is nothing else."""
        return hand[card] - rates[card] < keep.get(card, 0), rates[card] * WORTH[card]

    give = min(usable, key=price)
    return BankTrade({give: rates[give]}, {next(iter(missing)): 1})


def _answer(bot: BotInput, game: Position, decision: OpenDecision) -> Json:
    data = decision["payload"]
    match decision["kind"]:
        case "discard_cards" | "give_cards":
            return {"cards": _spare(game.hand, data["count"])}
        case "move_robber":
            return {"hex": max(data["allowed_hexes"], key=lambda hex: robber_value(game, hex))}
        case _:
            return answer(bot, decision)


def _spare(hand: Cards, count: int) -> Cards:
    """One after another the card that I have most of above what a city needs."""
    left = dict(hand)
    result: Cards = {}
    for _ in range(min(count, sum(hand.values()))):
        card = max((card for card in CARD_TYPES if left.get(card)), key=lambda card: left[card] - KEEP[card])
        left[card] -= 1
        result[card] = result.get(card, 0) + 1
    return result
