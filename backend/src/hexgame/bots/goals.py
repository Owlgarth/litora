"""What the Medium bot could work towards, how much each goal is worth, and how long it would take."""

from collections.abc import Iterator
from dataclasses import dataclass
from functools import cached_property
from math import comb, floor, sqrt

from hexgame.bots.building import islands_at, route_length, ways
from hexgame.bots.cards import best_city
from hexgame.bots.policy import Focus
from hexgame.bots.values import Position, can_settle, hexes_at, pips, spot_value, yields
from hexgame.engine.commands import (
    ActivateKnight,
    BuildCity,
    BuildCityWall,
    BuildRoad,
    BuildSettlement,
    BuildShip,
    Command,
    ImproveCity,
    PlayProgressCard,
    PromoteKnight,
    RecruitKnight,
)
from hexgame.engine.constants import (
    ABILITY_LEVEL,
    CARD_TYPES,
    COST_ACTIVATE,
    COST_CHEAP_CITY,
    COST_CITY,
    COST_CITY_WALL,
    COST_PROMOTE,
    COST_RECRUIT,
    COST_ROAD,
    COST_SETTLEMENT,
    COST_SHIP,
    LONGEST_ROUTE_MINIMUM,
    MAX_LEVEL,
    METROPOLIS_LEVEL,
    TRACK_COMMODITY,
    VP_LONGEST_ROUTE,
    VP_METROPOLIS,
)
from hexgame.engine.words import Cards, CardType, RouteKind

# These numbers were found in many thousand games. Change one only if a tournament gets better by it.
BANK_RATE = 4  # without a harbor
WORTH: dict[CardType, float] = {
    "brick": 0.8,
    "lumber": 0.8,
    "wool": 0.8,
    "grain": 1.4,
    "ore": 1.45,
    "paper": 1.35,
    "cloth": 1.35,
    "coin": 1.35,
}
PIECES: dict[RouteKind, Cards] = {"road": COST_ROAD, "ship": COST_SHIP}
UNCHARTED_FLOW = 2.5
NEW_CARD_FLOW = 1.5  # a card that I do not earn yet is worth more
GROWTH = 0.45  # points for one more card in every round, if five rounds are left
ROUNDS_PER_POINT = 1.6
VILLAGE_EXTRA = 0.7  # a city can stand there later
DRAW = 0.35  # a progress card
CAPITAL = 2.3
TOWARDS_CAPITAL = 0.4  # for each level
RAIDERS = 1.8  # how much an attack counts
NEVER = 25.0  # rounds
LONGEST_WAIT = 40  # half rounds
FASTER_OTHERS = 0.85  # for each road or ship on the way to a village
FOCUS = 1.25  # goals of the kind that somebody else wants
CITY_LOSS = 1.2  # what a city brings more than a village in one round


@dataclass(frozen=True, slots=True)
class Goal:
    name: str
    payoff: float  # in points
    cost: Cards  # everything until it is finished
    step_cost: Cards  # the price of the first step
    command: Command  # the first step
    points: int = 0  # what the first step brings at once
    place: str = ""  # where, or on which track, if there can be several goals with this name

    @property
    def key(self) -> str:
        """So that the same goal is found again after the next command."""
        return f"{self.name} {self.place}".rstrip()


def fits(goal: Goal, focus: Focus) -> bool:
    """Whether this is a goal of the kind that somebody else wants."""
    match focus:
        case "none":
            return False
        case "expand":
            return goal.name == "village"
        case "cities":
            return goal.name == "city"
        case "science" | "trade" | "politics":
            return goal.key == f"improvement {focus}"
        case "knights":
            return goal.name in ("wake", "promote", "recruit")
        case "route":
            return goal.name == "great road"
        case "sea":
            return isinstance(goal.command, BuildShip)


def plus(*piles: Cards) -> Cards:
    return {card: total for card in CARD_TYPES if (total := sum(pile.get(card, 0) for pile in piles))}


def minus(hand: Cards, cost: Cards) -> Cards:
    return plus(hand, {card: -number for card, number in cost.items()})


@dataclass(frozen=True)
class Outlook:
    """How my cards and the game will probably go on."""

    game: Position
    focus: Focus = "none"

    @cached_property
    def players(self) -> int:
        return len(self.game.view["players"])

    @cached_property
    def rates(self) -> dict[CardType, int]:
        return self.game.view["legal"].get("bank_rates") or dict.fromkeys(CARD_TYPES, BANK_RATE)

    @cached_property
    def flow(self) -> dict[CardType, float]:
        """The cards that I get in one round. Everybody's roll counts."""
        return {card: number * self.players / 36 for card, number in self.game.my_income.items()}

    @cached_property
    def rounds(self) -> float:
        """How long the game probably still goes on."""
        view = self.game.view
        missing = view["meta"]["vp_target"] - max(player["vp"] for player in view["players"])
        return min(14.0, max(1.0, ROUNDS_PER_POINT * missing))

    def growth(self, flow: float) -> float:
        """Points for more cards in every round. Early in the game, they are worth more than points."""
        return GROWTH * flow * self.rounds / 5

    def spot_flow(self, vertex: str, *, city: bool = False) -> float:
        """What a building brings in one round, with the worth of each card."""
        value = 0.0
        for name in hexes_at(self.game.topo, vertex):
            hex = self.game.hexes[name]
            if hex["terrain"] is None:
                value += UNCHARTED_FLOW
            for card, number in yields(hex["terrain"], city=city).items():
                value += pips(hex) * number * WORTH[card] * (1 if self.game.my_income.get(card) else NEW_CARD_FLOW)
        return value * self.players / 36

    def eta(self, cost: Cards, hand: Cards) -> float:
        """After how many rounds I can pay. What is left over can be traded with the bank."""

        def can_pay(half_rounds: int) -> bool:
            missing = packages = 0.0
            for card in CARD_TYPES:
                left = hand.get(card, 0) + self.flow.get(card, 0) * half_rounds / 2 - cost.get(card, 0)
                if left < 0:
                    missing -= left
                else:
                    packages += left / self.rates[card] if half_rounds else floor(left / self.rates[card])
            return packages >= missing

        if can_pay(0):
            return 0
        # Waiting never makes it worse, so the first time can be found by halving.
        too_early, enough = 0, LONGEST_WAIT + 1
        while enough - too_early > 1:
            middle = (too_early + enough) // 2
            if can_pay(middle):
                enough = middle
            else:
                too_early = middle
        return enough / 2 if enough <= LONGEST_WAIT else NEVER

    def value(self, goal: Goal) -> float:
        """The best goal has a high payoff, is near and costs little."""
        payoff = goal.payoff * (FOCUS if fits(goal, self.focus) else 1)
        waiting = self.eta(goal.cost, self.game.hand)
        return payoff / (1 + waiting) ** 2 / sqrt(sum(goal.cost.values()) + 3)

    def wins(self, goal: Goal) -> bool:
        """With its first step, I have enough points."""
        target = self.game.view["meta"]["vp_target"]
        return goal.points > 0 and self.game.vp(self.game.seat) + goal.points >= target

    def wins_now(self, goal: Goal) -> bool:
        return self.wins(goal) and self.eta(goal.step_cost, self.game.hand) == 0

    def score(self, goal: Goal) -> float:
        """What wins the game comes before everything else."""
        return self.value(goal) + (100 if self.wins(goal) else 0)

    # --- The Raiders ---

    def chance(self, rolls: int) -> float:
        """The chance of an attack within so many rolls. Each roll moves the Raiders with 1/2."""
        raiders = self.game.view["barbarians"]
        steps = raiders["length"] - raiders["position"]
        return sum(comb(rolls, sails) for sails in range(steps, rolls + 1)) / float(2**rolls)

    def raid(self, mine: float) -> float:
        """What an attack brings me if the levels of my active Wardens are `mine`."""
        view, seat = self.game.view, self.game.seat
        others = {
            player["seat"]: (player["knights_active"] + player["knights_total"]) / 2
            for player in view["players"]
            if player["seat"] != seat
        }
        at_risk = {
            building["owner"]
            for building in view["board"]["buildings"]
            if building["kind"] == "city" and building["metropolis"] is None
        }
        if view["barbarians"]["strength"] > mine + sum(others.values()):
            loses = seat in at_risk and all(others[other] >= mine for other in at_risk if other != seat)
            return -1 - self.growth(CITY_LOSS) if loses else 0
        best = max(others.values(), default=0)
        return 1 if mine > best else 0.35 if mine == best and mine else 0


def all_goals(look: Outlook) -> list[Goal]:
    """Everything I could buy, also what I cannot pay yet. The best one first."""
    found = [*_villages(look), *_cities(look), *_improvements(look), *_great_road(look), *_wardens(look)]
    return sorted(found, key=look.score, reverse=True)


def _villages(look: Outlook) -> Iterator[Goal]:
    game = look.game
    build, supply = game.view["legal"]["build"], game.view["players"][game.seat]["supply"]
    if not supply["settlement"]:
        return
    mine = set(game.view["players"][game.seat]["island_bonuses"])
    mine.update(island for vertex in game.my_buildings for island in islands_at(game, vertex))

    def value(vertex: str) -> tuple[float, int]:
        new_island = not islands_at(game, vertex) & mine
        harbor = 0.15 if vertex in game.harbor_vertices else 0
        return 1 + VILLAGE_EXTRA + look.growth(look.spot_flow(vertex)) + new_island + harbor, 1 + new_island

    for vertex in build["settlement"]["vertices"]:
        payoff, points = value(vertex)
        yield Goal("village", payoff, COST_SETTLEMENT, COST_SETTLEMENT, BuildSettlement(vertex), points, vertex)
    for kind, price in PIECES.items():
        for vertex, way in ways(game, kind).items():
            if not way.steps or way.steps > supply[kind] or way.first not in build[kind]["edges"]:
                continue
            if can_settle(game, vertex):
                payoff = value(vertex)[0] * FASTER_OTHERS**way.steps
                cost = plus(*[price] * way.steps, COST_SETTLEMENT)
                yield Goal("village", payoff, cost, price, _piece(kind, way.first), place=vertex)


def _piece(kind: RouteKind, edge: str) -> Command:
    return BuildRoad(edge) if kind == "road" else BuildShip(edge)


def cheap_city(game: Position) -> str | None:
    """The ID of my card that makes a city cheaper."""
    return next((card["card_id"] for card in game.view["me"]["progress"] if card["card_type"] == "cheap_city"), None)


def _cities(look: Outlook) -> Iterator[Goal]:
    card = cheap_city(look.game)
    cost = COST_CHEAP_CITY if card else COST_CITY
    for vertex in look.game.view["legal"]["build"]["city"]["vertices"]:
        more = look.spot_flow(vertex, city=True) - look.spot_flow(vertex)
        # rule: PC-04. The card can be played as soon as I can pay, also in the turn in which I draw it.
        command = PlayProgressCard(card, {"vertex": vertex}) if card else BuildCity(vertex)
        yield Goal("city", 1 + look.growth(more), cost, cost, command, 1, vertex)


def _improvements(look: Outlook) -> Iterator[Goal]:
    game = look.game
    for track, entry in game.view["legal"]["improve"].items():
        if not entry["allowed"]:
            continue
        level, capital = entry["cost"], game.view["metropolises"][track]  # the cost is the number of the new level
        payoff = DRAW * 2 * look.rounds / 5 * look.players / 36 * (2 if level == 1 else 1)
        payoff += 0.25 if level == ABILITY_LEVEL else 0.1
        if entry["gives_metropolis"]:
            payoff += CAPITAL
        elif level == MAX_LEVEL and capital and capital["owner"] == game.seat:
            payoff += 0.5
        elif level < METROPOLIS_LEVEL and not capital:
            payoff += TOWARDS_CAPITAL * level
        cost: Cards = {TRACK_COMMODITY[track]: level}
        place = best_city(game, entry["metropolis_vertices"]) if entry["gives_metropolis"] else None
        points = VP_METROPOLIS if place else 0
        yield Goal("improvement", payoff, cost, cost, ImproveCity(track, place), points, track)


def _great_road(look: Outlook) -> Iterator[Goal]:
    game = look.game
    lengths = game.view["longest_route"]["lengths"]
    if game.view["longest_route"]["holder"] == game.seat:
        return
    needed = max([LONGEST_ROUTE_MINIMUM, *(lengths[seat] + 1 for seat in game.others)])
    if lengths[game.seat] + 2 < needed:
        return
    for kind, price in PIECES.items():
        for edge in game.view["legal"]["build"][kind]["edges"]:
            missing = needed - route_length(game, (edge, kind))
            if missing <= 0:
                yield Goal("great road", 1.6, price, price, _piece(kind, edge), VP_LONGEST_ROUTE)
            elif missing == 1 and game.view["players"][game.seat]["supply"][kind] > 1:
                yield Goal("great road", 1.2, plus(price, price), price, _piece(kind, edge))


def _wardens(look: Outlook) -> Iterator[Goal]:
    game, knights = look.game, look.game.view["legal"]["knights"]
    me = game.view["players"][game.seat]
    level = {knight["vertex"]: knight["level"] for knight in game.view["board"]["knights"]}
    active, now = me["knights_active"], look.raid(me["knights_active"])
    soon, later = look.chance(look.players), look.chance(2 * look.players)
    one_more = RAIDERS * later * (look.raid(active + 1) - now)
    if resting := knights["activate"]["vertices"]:
        strongest = max(resting, key=lambda vertex: level[vertex])
        gain = max(look.raid(active + level[strongest]) - now, 0.6 * (look.raid(me["knights_total"]) - now))
        payoff = RAIDERS * max(soon, 0.6 * later) * gain + 0.03
        yield Goal("wake", payoff, COST_ACTIVATE, COST_ACTIVATE, ActivateKnight(strongest))
    if places := knights["promote"]["vertices"]:
        weakest = min(places, key=lambda vertex: level[vertex])
        yield Goal("promote", one_more + 0.08, COST_PROMOTE, COST_PROMOTE, PromoteKnight(weakest))
    if places := knights["recruit"]["vertices"]:
        # Not where a village could stand later, if there is another place.
        vertex = min(places, key=lambda vertex: (can_settle(game, vertex), spot_value(game, vertex)))
        extra = 0.35 if not me["knights_total"] else 0.15 if me["knights_total"] < 3 else 0.05
        cost = plus(COST_RECRUIT, COST_ACTIVATE)
        yield Goal("recruit", one_more + extra, cost, COST_RECRUIT, RecruitKnight(vertex))
    if walls := game.view["legal"]["build"]["city_wall"]["vertices"]:
        above = min(4, max(0, me["hand_count"] - me["hand_limit"]))
        payoff = 0.12 + 0.12 * above
        yield Goal("rampart", payoff, COST_CITY_WALL, COST_CITY_WALL, BuildCityWall(best_city(game, walls)))
