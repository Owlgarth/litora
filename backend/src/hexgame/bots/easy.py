"""The Easy bot. It looks only at the next command, does not plan ahead, and makes no offers."""

import random
from dataclasses import dataclass

from hexgame.bots.answers import answer, best_robber_hex, is_good_trade, usefulness
from hexgame.bots.building import setup_road, targets
from hexgame.bots.cards import PLANS, best_city
from hexgame.bots.policy import BotInput
from hexgame.bots.values import Position, can_settle, card_value, position_of, spot_value, vertices_of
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
    CommodityExchangeOffer,
    DiscardProgressCard,
    EndTurn,
    ImproveCity,
    PlaceSetupCity,
    PlaceSetupRoute,
    PlaceSetupSettlement,
    PlayProgressCard,
    RecruitKnight,
    ResolveDecision,
    RespondTrade,
    RollDice,
)
from hexgame.engine.constants import (
    CARD_TYPES,
    COST_ACTIVATE,
    COST_CITY,
    COST_CITY_WALL,
    COST_RECRUIT,
    COST_ROAD,
    COST_SETTLEMENT,
    COST_SHIP,
    RESOURCES,
    TRACK_COMMODITY,
)
from hexgame.engine.view import BuildActions, KnightActions, OfferView, SetupActions, View
from hexgame.engine.words import Cards

ALMOST_WON = 2  # points that are missing
ENOUGH_KNIGHTS = 3  # the sum of my levels
RAIDERS_COMING = 4  # steps. From here on, a weak defence comes before Villages and Cities


@dataclass(frozen=True, slots=True)
class Purchase:
    value: float
    cost: Cards
    command: Command


def waits_for(view: View, seat: int) -> list[OfferView]:
    """Offers of other players that this seat has not answered yet."""
    return [
        offer
        for offer in view["offers"]
        if seat in offer["to"] and seat not in offer["accepted"] and seat not in offer["declined"]
    ]


class EasyBot:
    def __init__(self, mistakes: float = 0.15) -> None:
        self.mistakes = mistakes  # how much chance there is in its choices

    def choose(self, game: BotInput) -> Command:
        view, legal = game.view, game.view["legal"]
        if legal["decisions"]:
            decision = legal["decisions"][0]
            return ResolveDecision(decision["id"], answer(game, decision))
        position = position_of(view, game.topo)
        # Also in its own turn: the trade happens at once then (TRD-13).
        if offers := waits_for(view, position.seat):
            return respond(position, offers[0])
        if legal["setup"]:
            return self._set_up(position, legal["setup"], game.rng)
        if card := play_card(position):
            return card
        if legal["can_roll"]:
            return RollDice()
        if "build" in legal:
            return self._act(position, game.rng)
        return EndTurn()

    def _set_up(self, game: Position, setup: SetupActions, rng: random.Random) -> Command:
        vertices = setup.get("vertices")
        if not vertices:
            piece, edge = setup_road(game, setup["edges"])
            return PlaceSetupRoute(edge, piece)
        first = game.view["meta"]["phase"] == "SETUP_R1"

        def value(vertex: str) -> float:
            return spot_value(game, vertex, city=not first) * (1 + rng.uniform(-self.mistakes, self.mistakes))

        vertex = max(vertices, key=value)
        return PlaceSetupSettlement(vertex) if first else PlaceSetupCity(vertex)

    def _act(self, game: Position, rng: random.Random) -> Command:
        """One command of the action phase. Everything here costs something, so the turn always ends."""
        legal = game.view["legal"]
        if chase := chase_robber(game, legal["knights"], rng):
            return chase
        resources = [card for card in RESOURCES if game.hand.get(card, 0)]
        if resources and (seats := legal.get("exchange_targets")):
            return CommodityExchangeOffer(seats[0], max(resources, key=lambda card: game.hand[card]))
        possible = []
        for purchase in sorted(purchases(game), key=lambda purchase: -purchase.value):
            if command := pay_for(game, purchase):
                possible.append(command)
        if possible:
            return rng.choice(possible[:3]) if rng.random() < self.mistakes else possible[0]
        if legal["discardable_progress_cards"]:
            return DiscardProgressCard(min(game.view["me"]["progress"], key=usefulness)["card_id"])
        return EndTurn()


def respond(game: Position, offer: OfferView) -> Command:
    """Accept what helps me, but never help a player who almost wins."""
    can_pay = all(game.hand.get(card, 0) >= number for card, number in offer["receive"].items())
    missing = game.view["meta"]["vp_target"] - game.vp(offer["seat"])
    good = can_pay and is_good_trade(game, offer["receive"], offer["give"]) and missing > ALMOST_WON
    return RespondTrade(offer["id"], "accept" if good else "decline")


def play_card(game: Position, but: str = "") -> Command | None:
    """The first card that is worth playing now. `but` is a type that somebody else decides about."""
    for card in game.view["legal"]["playable_cards"]:
        if card["card_type"] == but:
            continue
        params = PLANS[card["card_type"]](game, card["param_options"])
        if params is not None:
            return PlayProgressCard(card["card_id"], params)
    return None


def chase_robber(game: Position, knights: KnightActions, rng: random.Random) -> Command | None:
    """Send the Bandit away if it stands next to one of my buildings."""
    robber = game.view["board"]["robber"]
    if robber is None or not knights["chase_robber"]:
        return None
    if not any(game.buildings.get(vertex) == game.seat for vertex in vertices_of(game.topo, robber)):
        return None
    return ChaseRobber(knights["chase_robber"][0], best_robber_hex(game, knights["robber_hexes"], rng))


def purchases(game: Position) -> list[Purchase]:
    """Everything I would like to buy now, whether I can pay for it or not."""
    legal = game.view["legal"]
    return [*_buildings(game, legal["build"]), *_improvements(game), *_knights(game, legal["knights"])]


def _buildings(game: Position, build: BuildActions) -> list[Purchase]:
    found = []
    if villages := build["settlement"]["vertices"]:
        vertex = max(villages, key=lambda vertex: spot_value(game, vertex))
        found.append(Purchase(20 + spot_value(game, vertex) / 10, COST_SETTLEMENT, BuildSettlement(vertex)))
    # A road only makes sense while there is no place for a village yet.
    elif target := next((t for t in targets(game) if t.first in build[t.kind]["edges"]), None):
        road = target.kind == "road"
        command = BuildRoad(target.first) if road else BuildShip(target.first)
        found.append(Purchase(9 + target.value / 10, COST_ROAD if road else COST_SHIP, command))
    if cities := build["city"]["vertices"]:
        found.append(Purchase(18, COST_CITY, BuildCity(best_city(game, cities))))
    me = game.view["players"][game.seat]
    if (walls := build["city_wall"]["vertices"]) and me["hand_count"] > me["hand_limit"] - 2:
        found.append(Purchase(8, COST_CITY_WALL, BuildCityWall(best_city(game, walls))))
    return found


def _improvements(game: Position) -> list[Purchase]:
    found = []
    for track, entry in game.view["legal"]["improve"].items():
        if not entry["allowed"]:
            continue
        gains = entry["gives_metropolis"]
        place = best_city(game, entry["metropolis_vertices"]) if gains else None
        value = 30 if gains else 12 + entry["cost"]  # the cost is the number of the new level
        found.append(Purchase(value, {TRACK_COMMODITY[track]: entry["cost"]}, ImproveCity(track, place)))
    return found


def _knights(game: Position, knights: KnightActions) -> list[Purchase]:
    raiders, found = game.view["barbarians"], []
    weak = raiders["defence"] <= raiders["strength"]
    danger = weak and raiders["length"] - raiders["position"] <= RAIDERS_COMING
    if resting := knights["activate"]["vertices"]:
        level = {knight["vertex"]: knight["level"] for knight in game.view["board"]["knights"]}
        strongest = max(resting, key=lambda vertex: level[vertex])
        found.append(Purchase(25 if danger else 5, COST_ACTIVATE, ActivateKnight(strongest)))
    places = knights["recruit"]["vertices"]
    if places and game.view["players"][game.seat]["knights_total"] < ENOUGH_KNIGHTS:
        # Not where a village could stand later, if there is another place.
        vertex = min(places, key=lambda vertex: (can_settle(game, vertex), spot_value(game, vertex)))
        value = 22 if danger else 15 if weak else 6
        found.append(Purchase(value, COST_RECRUIT, RecruitKnight(vertex)))
    return found


def pay_for(game: Position, purchase: Purchase) -> Command | None:
    """The purchase itself, or one trade with the bank if the purchase is certain after some trades."""
    hand, cost, rates = game.hand, purchase.cost, game.view["legal"]["bank_rates"]
    missing = {card: n - hand.get(card, 0) for card, n in cost.items() if n > hand.get(card, 0)}
    if not missing:
        return purchase.command
    bank = game.view["bank"]["cards"]
    if any(bank.get(card, 0) < number for card, number in missing.items()):
        return None
    packages = {card: (hand.get(card, 0) - cost.get(card, 0)) // rates[card] for card in CARD_TYPES}
    usable = [card for card in CARD_TYPES if card not in missing and packages[card] > 0]
    if sum(packages[card] for card in usable) < sum(missing.values()):
        return None
    give = min(usable, key=lambda card: rates[card] * card_value(game, card))
    return BankTrade({give: rates[give]}, {next(iter(missing)): 1})
