"""When the Easy bot plays each progress card, and with which parameters."""

from collections.abc import Callable
from typing import cast

from hexgame.bots.answers import robber_value, threat
from hexgame.bots.building import targets
from hexgame.bots.values import (
    Position,
    card_value,
    hexes_at,
    income,
    pips,
    spot_value,
    vertices_of,
    yields,
)
from hexgame.engine.constants import CARD_TYPES
from hexgame.engine.words import CardType, Json, PieceKind, Track

RAIDERS_NEAR = 2  # steps

# Gets the position and the values to choose from. None means that the bot keeps the card.
type Plan = Callable[[Position, Json], Json | None]


def raiders_are_near(game: Position) -> bool:
    raiders = game.view["barbarians"]
    return raiders["length"] - raiders["position"] <= RAIDERS_NEAR


def _always(game: Position, options: Json) -> Json | None:
    return {}


def _cards_for(game: Position, total: int) -> int:
    """How many cards I get when this total is rolled."""
    count = 0
    for vertex in game.my_buildings:
        for name in hexes_at(game.topo, vertex):
            hex = game.hexes[name]
            if hex["number"] == total and name != game.view["board"]["robber"]:
                count += sum(yields(hex["terrain"], city=vertex in game.cities).values())
    return count


def _set_dice(game: Position, options: Json) -> Json | None:
    total = max((total for total in range(2, 13) if total != 7), key=lambda total: _cards_for(game, total))
    if _cards_for(game, total) < 3:
        return None
    marked = max(1, total - 6)  # a low Omen die gives the others fewer progress cards
    return {"marked_die": marked, "plain_die": total - marked}


def best_city(game: Position, vertices: list[str]) -> str:
    return max(vertices, key=lambda vertex: spot_value(game, vertex, city=True))


def _discount_improvement(game: Position, options: Json) -> Json | None:
    levels = game.view["players"][game.seat]["levels"]
    tracks = cast(list[Track], options["track"])
    track = max(tracks, key=lambda track: levels[track])
    places = options["metropolis_vertex"].get(track)
    return {"track": track, "metropolis_vertex": best_city(game, places)} if places else {"track": track}


def _best_city_place(game: Position, options: Json) -> Json | None:
    return {"vertex": best_city(game, options["vertex"])}


def _swap_numbers(game: Position, options: Json) -> Json | None:
    names = cast(list[str], options["hex_a"])
    weight = {name: _weight(game, name) for name in names}
    often = {name: pips(game.hexes[name]) for name in names}

    def gain(pair: tuple[str, str]) -> int:
        a, b = pair
        return (often[b] - often[a]) * (weight[a] - weight[b])

    pairs = [(a, b) for number, a in enumerate(names) for b in names[number + 1 :]]
    best = max(pairs, key=gain)
    return {"hex_a": best[0], "hex_b": best[1]} if gain(best) > 2 else None


def _weight(game: Position, hex: str) -> int:
    """My buildings at a hex minus those of the others. Cities count twice."""
    weight = 0
    for vertex in vertices_of(game.topo, hex):
        if vertex in game.buildings:
            weight += (2 if vertex in game.cities else 1) * (1 if game.buildings[vertex] == game.seat else -1)
    return weight


def _free_roads(game: Position, options: Json) -> Json | None:
    return {} if targets(game) else None


def _free_promotions(game: Position, options: Json) -> Json | None:
    level = {knight["vertex"]: knight["level"] for knight in game.view["board"]["knights"]}
    ranked = sorted(options["knights"], key=lambda vertex: -level[vertex])
    if len(ranked) == 1:
        return {"knights": ranked}
    first, second = ranked[:2]
    left = game.view["players"][game.seat]["supply"][cast(PieceKind, f"knight_{level[first] + 1}")]
    # Two of the same level need two pieces of the next level.
    both = level[first] != level[second] or left >= 2
    return {"knights": [first, second] if both else [first]}


def _trade_rate_boost(game: Position, options: Json) -> Json | None:
    card = max(CARD_TYPES, key=lambda card: game.hand.get(card, 0))
    rate = game.view["legal"].get("bank_rates", {}).get(card, 0)
    return {"card_type": card} if game.hand.get(card, 0) >= 4 and rate > 2 else None


def _take_type(name: str) -> Plan:
    """The type that the others earn most of and that I want."""

    def plan(game: Position, options: Json) -> Json | None:
        earned = income(game, [vertex for vertex, owner in game.buildings.items() if owner != game.seat])
        types = cast(list[CardType], options[name])
        return {name: max(types, key=lambda card: earned.get(card, 0) * card_value(game, card))}

    return plan


def _place_merchant(game: Position, options: Json) -> Json | None:
    return {"hex": max(options["hex"], key=lambda hex: pips(game.hexes[hex]))}


def _remove_route(game: Position, options: Json) -> Json | None:
    foreign = [edge for edge in options["edge"] if game.routes[edge][0] != game.seat]
    return {"edge": max(foreign, key=lambda edge: threat(game, game.routes[edge][0]))} if foreign else None


def _most_dangerous(game: Position, options: Json) -> Json | None:
    return {"target": max(options["target"], key=lambda seat: threat(game, seat))}


def _activate_all_knights(game: Position, options: Json) -> Json | None:
    return {} if raiders_are_near(game) else None


def _force_displace(game: Position, options: Json) -> Json | None:
    level = {knight["vertex"]: knight["level"] for knight in game.view["board"]["knights"]}
    return {"vertex": max(options["vertex"], key=lambda vertex: level[vertex])}


def _robber_tax(game: Position, options: Json) -> Json | None:
    hex = max(options["hex"], key=lambda hex: robber_value(game, hex))
    return {"hex": hex} if robber_value(game, hex) > 0 else None


PLANS: dict[str, Plan] = {
    "set_dice": _set_dice,
    "discount_improvement": _discount_improvement,
    "free_wall": _best_city_place,
    "swap_numbers": _swap_numbers,
    "grain_harvest": _always,
    "cheap_city": _best_city_place,
    "ore_harvest": _always,
    "free_roads": _free_roads,
    "free_promotions": _free_promotions,
    "commodity_exchange": _always,
    "take_from_leader": _most_dangerous,
    "place_merchant": _place_merchant,
    "trade_rate_boost": _trade_rate_boost,
    "take_resource_type": _take_type("resource"),
    "take_commodity_type": _take_type("commodity"),
    "remove_route": _remove_route,
    "steal_progress_card": _most_dangerous,
    "activate_all_knights": _activate_all_knights,
    "force_displace": _force_displace,
    "robber_tax": _robber_tax,
    "defect_knight": _most_dangerous,
    "leader_gifts": _always,
    "leaders_discard": _always,
}
