"""How good places and cards are. All bots use these numbers."""

from collections.abc import Iterable
from dataclasses import dataclass
from functools import cached_property

from hexgame.engine.constants import CARD_TYPES, CITY_GETS, COMMODITIES, PIPS, SETTLEMENT_GETS
from hexgame.engine.state import Topology
from hexgame.engine.view import HexView, View
from hexgame.engine.words import Cards, CardType, RouteKind, Terrain

UNCHARTED = 3.0  # points for a hex that nobody knows yet
NEW_CARD = 1.4  # a card that I do not earn yet is worth more


AHEAD = 1  # points that a friend may have more than I


@dataclass(frozen=True)
class Position:
    """The view, with everything that is looked up often. All places are string IDs."""

    view: View
    topo: Topology
    seat: int
    hexes: dict[str, HexView]
    buildings: dict[str, int]  # crossing -> owner
    cities: frozenset[str]  # crossings with a city that produces like one
    knights: dict[str, int]  # crossing -> owner
    routes: dict[str, tuple[int, RouteKind]]  # edge -> owner and kind
    pressure: int | None = None  # a player who counts as more dangerous than they are
    moods: tuple[float, ...] = ()  # of each player towards me, from -1 to 1

    @property
    def hand(self) -> Cards:
        return self.view["me"]["hand"]

    @property
    def others(self) -> list[int]:
        return [player["seat"] for player in self.view["players"] if player["seat"] != self.seat]

    def mood(self, seat: int) -> float:
        """How this player feels about me, as far as it counts. A friend who is ahead is still the one to stop."""
        mood = self.moods[seat] if self.moods else 0.0
        return min(0.0, mood) if self.vp(seat) > self.vp(self.seat) + AHEAD else mood

    def vp(self, seat: int) -> int:
        return self.view["players"][seat]["vp"]

    @cached_property
    def my_buildings(self) -> list[str]:
        return [vertex for vertex, owner in self.buildings.items() if owner == self.seat]

    @cached_property
    def my_income(self) -> dict[CardType, int]:
        return income(self, self.my_buildings)

    @cached_property
    def harbor_vertices(self) -> frozenset[str]:
        edges = [harbor["edge"] for harbor in self.view["board"]["harbors"]]
        return frozenset(vertex for edge in edges for vertex in ends_of(self.topo, edge))


def position_of(view: View, topo: Topology, pressure: int | None = None, moods: tuple[float, ...] = ()) -> Position:
    board = view["board"]
    return Position(
        view=view,
        topo=topo,
        seat=view["me"]["seat"],
        hexes={hex["id"]: hex for hex in board["hexes"]},
        buildings={building["vertex"]: building["owner"] for building in board["buildings"]},
        cities=frozenset(building["vertex"] for building in board["buildings"] if building["kind"] == "city"),
        knights={knight["vertex"]: knight["owner"] for knight in board["knights"]},
        routes={route["edge"]: (route["owner"], route["kind"]) for route in board["routes"]},
        pressure=pressure,
        moods=moods,
    )


def hexes_at(topo: Topology, vertex: str) -> list[str]:
    return [topo.hex_ids[hex] for hex in topo.vertex_hexes[topo.vertex_index[vertex]]]


def vertices_of(topo: Topology, hex: str) -> list[str]:
    return [topo.vertex_ids[vertex] for vertex in topo.hex_vertices[topo.hex_index[hex]]]


def ends_of(topo: Topology, edge: str) -> list[str]:
    return [topo.vertex_ids[vertex] for vertex in topo.edge_vertices[topo.edge_index[edge]]]


def neighbours(topo: Topology, vertex: str) -> list[str]:
    return [topo.vertex_ids[near] for near in topo.vertex_vertices[topo.vertex_index[vertex]]]


def yields(terrain: Terrain | None, *, city: bool) -> Cards:
    """The cards of one hex for one building. Gold counts as ore, because ore is always useful."""
    if terrain is None:
        return {}
    if terrain == "gold":
        return {"ore": 2 if city else 1}
    return (CITY_GETS if city else SETTLEMENT_GETS).get(terrain, {})


def pips(hex: HexView) -> int:
    """How often the number of a hex comes in 36 rolls."""
    return 0 if hex["number"] is None else PIPS[hex["number"]]


def income(game: Position, vertices: Iterable[str]) -> dict[CardType, int]:
    """The average number of cards in 36 rolls from the buildings at these crossings."""
    result: dict[CardType, int] = {}
    for vertex in vertices:
        for name in hexes_at(game.topo, vertex):
            hex = game.hexes[name]
            for card, number in yields(hex["terrain"], city=vertex in game.cities).items():
                result[card] = result.get(card, 0) + number * pips(hex)
    return result


def spot_value(game: Position, vertex: str, *, city: bool = False) -> float:
    """How good a village, or a city, is at a crossing."""
    value, cards = 0.0, set[CardType]()
    for name in hexes_at(game.topo, vertex):
        hex = game.hexes[name]
        if hex["terrain"] is None:
            value += UNCHARTED
        for card, number in yields(hex["terrain"], city=city).items():
            value += pips(hex) * number * (1.0 if game.my_income.get(card) else NEW_CARD)
            cards.add(card)
    value += 0.5 * len(cards)
    if vertex in game.harbor_vertices:
        value += 1
    if city and not cards & set(COMMODITIES):
        value -= 3
    return value


def can_settle(game: Position, vertex: str) -> bool:
    """On land, free, and with no building next to it."""
    if not game.topo.vertex_is_land[game.topo.vertex_index[vertex]]:
        return False
    if vertex in game.buildings or vertex in game.knights:
        return False
    return not any(near in game.buildings for near in neighbours(game.topo, vertex))


def card_value(game: Position, card: CardType) -> float:
    """How much I want one more card of a type."""
    value = 1.2 if card in ("grain", "ore") else 1.1 if card in COMMODITIES else 1.0
    owned = game.hand.get(card, 0)
    return value * (1.5 if owned == 0 else 1.0 if owned <= 2 else 0.6)


def cheapest(game: Position, count: int, pile: Cards | None = None) -> Cards:
    """The cards that hurt least: one after another the one I have most of."""
    left = dict(game.hand if pile is None else pile)
    result: Cards = {}
    for _ in range(min(count, sum(left.values()))):
        card = max(CARD_TYPES, key=lambda card: left.get(card, 0))  # the first one if several are equal
        left[card] -= 1
        result[card] = result.get(card, 0) + 1
    return result


def dearest(game: Position, count: int, pile: Cards) -> Cards:
    """The cards that help most, not too many of the same type. Empty if the pile is empty."""
    left = dict(pile)
    result: Cards = {}
    for _ in range(min(count, sum(left.values()))):
        possible = [card for card in CARD_TYPES if left.get(card, 0) > 0]
        card = max(possible, key=lambda card: card_value(game, card) - 0.3 * result.get(card, 0))
        left[card] -= 1
        result[card] = result.get(card, 0) + 1
    return result
