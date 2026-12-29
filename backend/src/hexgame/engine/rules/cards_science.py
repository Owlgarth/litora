"""The cards of the science deck."""

from typing import Any

from hexgame.engine.constants import COST_CHEAP_CITY, NUMBERS_NOT_SWAPPED, TRACKS
from hexgame.engine.context import Answers, Context, Problem, Question, Rules, require
from hexgame.engine.events import CardsTransferred, CityWallBuilt, DiceSet, NumberTokensSwapped, RoadBuilt, ShipBuilt
from hexgame.engine.queries import allowed, cities, hex_resource, owners_at_hex
from hexgame.engine.rules.building import city_problem, road_problem, upgrade, wall_problem
from hexgame.engine.rules.card import Card, bad, one_of
from hexgame.engine.rules.dice import roll
from hexgame.engine.rules.improvements import gives_metropolis, improve, improve_problem, next_cost
from hexgame.engine.rules.knights import promote_at, promote_problem
from hexgame.engine.rules.places import cost_problem, supply_problem, vertex_of
from hexgame.engine.rules.sea import discover, ship_problem
from hexgame.engine.state import Decision, GameState
from hexgame.engine.words import CardType, ErrorCode, Json, RouteKind, Track

DIE = [1, 2, 3, 4, 5, 6]


# set_dice


def _always(state: GameState, seat: int) -> bool:
    return True


def _die(value: Any) -> int:
    if type(value) is not int or value not in DIE:
        bad()
    return value


def set_dice(ctx: Context, seat: int, params: Json) -> None:
    """Choose the Omen and Plain dice. Only the Event die is rolled (DIC-02)."""
    marked, plain = _die(params.get("marked_die")), _die(params.get("plain_die"))
    ctx.emit(DiceSet(seat, marked, plain))
    roll(ctx, seat, marked, plain, chosen=True)


def _dice_options(state: GameState, seat: int) -> Json:
    return {"marked_die": list(DIE), "plain_die": list(DIE)}


# discount_improvement


def _cheaper_tracks(state: GameState, seat: int) -> list[Track]:
    """Tracks whose next level the seat may buy and can pay with the discount."""
    return [
        track
        for track in TRACKS
        if improve_problem(state, seat, track) is None
        and cost_problem(state, seat, next_cost(state, seat, track, discount=1)) is None
    ]


def discount_improvement(ctx: Context, seat: int, params: Json) -> None:
    improve(ctx, seat, params.get("track"), params.get("metropolis_vertex"), discount=1)


def _improvement_options(state: GameState, seat: int) -> Json:
    tracks = _cheaper_tracks(state, seat)
    places = [state.topo.vertex_ids[vertex] for vertex in cities(state, seat, without_metropolis=True)]
    gaining = [track for track in tracks if gives_metropolis(state, seat, track)]
    return {"track": tracks, "metropolis_vertex": {track: places for track in gaining}}


# free_wall


def _wall_places(state: GameState, seat: int) -> list[str]:
    return allowed(state.topo.vertex_ids, lambda vertex: wall_problem(state, seat, vertex))


def free_wall(ctx: Context, seat: int, params: Json) -> None:
    vertex = vertex_of(ctx.state, params.get("vertex"))
    require(wall_problem(ctx.state, seat, vertex))
    ctx.emit(CityWallBuilt(seat, ctx.state.topo.vertex_ids[vertex], {}))


# swap_numbers


def _swappable(state: GameState) -> list[str]:
    """Known Tiles whose Number marker can be swapped, also with the Bandit on them (SEA-38)."""
    board = state.board
    return [
        name
        for hex, name in enumerate(state.topo.hex_ids)
        if board.hex_discovered[hex]
        and board.hex_number[hex] is not None
        and board.hex_number[hex] not in NUMBERS_NOT_SWAPPED
    ]


def swap_numbers(ctx: Context, seat: int, params: Json) -> None:
    first, second, names = params.get("hex_a"), params.get("hex_b"), _swappable(ctx.state)
    if first not in names or second not in names or first == second:
        bad("SEA-38")
    numbers, index = ctx.state.board.hex_number, ctx.state.topo.hex_index
    old_first, old_second = numbers[index[first]], numbers[index[second]]
    assert old_first is not None and old_second is not None
    ctx.emit(NumberTokensSwapped(first, second, old_second, old_first))


# grain_harvest and ore_harvest


def _harvest_count(state: GameState, seat: int, resource: CardType) -> int:
    """2 cards for each Tile next to a building of the seat, as far as the bank has them."""
    # Tiles count, not buildings. The Bandit does not matter.
    tiles = [
        hex
        for hex in range(len(state.topo.hex_ids))
        if state.board.hex_discovered[hex]
        and hex_resource(state, hex) == resource
        and seat in owners_at_hex(state, hex)
    ]
    return min(2 * len(tiles), state.bank.get(resource, 0))


def _harvest(resource: CardType, name: str) -> Card:
    def play(ctx: Context, seat: int, params: Json) -> None:
        ctx.emit(CardsTransferred(None, seat, {resource: _harvest_count(ctx.state, seat, resource)}, name))

    return Card(lambda state, seat: _harvest_count(state, seat, resource) > 0, play)


# cheap_city


def _cheap_cities(state: GameState, seat: int) -> list[str]:
    if cost_problem(state, seat, COST_CHEAP_CITY):
        return []
    return allowed(state.topo.vertex_ids, lambda vertex: city_problem(state, seat, vertex))


def cheap_city(ctx: Context, seat: int, params: Json) -> None:
    upgrade(ctx, seat, params.get("vertex"), COST_CHEAP_CITY)


# free_roads


def free_places(state: GameState, seat: int, kinds: list[RouteKind]) -> dict[RouteKind, list[str]]:
    """Where the seat could place a road or a ship without paying. Kinds that are not allowed have no places."""
    names = state.topo.edge_ids
    places: dict[RouteKind, list[str]] = {"road": [], "ship": []}
    if "road" in kinds:
        places["road"] = allowed(names, lambda edge: road_problem(state, seat, edge))
    if "ship" in kinds and supply_problem(state, seat, "ship") is None:
        places["ship"] = allowed(names, lambda edge: ship_problem(state, seat, edge))
    return places


def _can_place_free(state: GameState, seat: int) -> bool:
    return any(free_places(state, seat, ["road", "ship"]).values())


def free_roads(ctx: Context, seat: int, params: Json) -> None:
    ctx.then("progress.ask_free_route", seat=seat, kinds=["road", "ship"], remaining=2)


def ask_free_route(ctx: Context, data: Json, answers: Answers) -> None:
    """Ask for the next free piece. The places are new each time, because one piece can continue from the last."""
    seat, kinds, remaining = data["seat"], data["kinds"], data["remaining"]
    edges = free_places(ctx.state, seat, kinds)
    if remaining == 0 or not any(edges.values()):
        return
    payload = {"remaining": remaining, "kinds": kinds, "edges": edges}
    ctx.ask([Question("place_free_route", seat, payload)], "progress.place_free_route", **data)


def place_free_route(ctx: Context, data: Json, answers: Answers) -> None:
    seat = data["seat"]
    answer = answers[seat]
    if answer.get("forfeit") is True:
        return
    edge = answer["edge"]
    # The last step put on the stack runs first: a choice of gold comes before the next piece.
    ctx.then("progress.ask_free_route", seat=seat, kinds=data["kinds"], remaining=data["remaining"] - 1)
    ctx.emit(RoadBuilt(seat, edge, {}) if answer["piece"] == "road" else ShipBuilt(seat, edge, {}))
    discover(ctx, seat, ctx.state.topo.edge_index[edge])


def check_free_route(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """Either stop, or a piece and a Path that belong together in the question."""
    if answer.get("forfeit") is True:
        return None
    piece = answer.get("piece")
    if piece in ("road", "ship") and answer.get("edge") in decision.payload["edges"][piece]:
        return None
    return Problem(ErrorCode.ILLEGAL_PLACEMENT, "PC-08")


# free_promotions


def _promotable(state: GameState, seat: int) -> list[str]:
    return allowed(state.topo.vertex_ids, lambda vertex: promote_problem(state, seat, vertex))


def free_promotions(ctx: Context, seat: int, params: Json) -> None:
    """Promote 1 or 2 different knights. All limits of KN-12 apply, only the cost does not."""
    knights = params.get("knights")
    if not isinstance(knights, list) or len(knights) not in (1, 2) or any(knights.count(k) > 1 for k in knights):
        bad()
    for name in knights:
        promote_at(ctx, seat, name, {})


CARDS: dict[str, Card] = {
    "set_dice": Card(_always, set_dice, _dice_options),
    "discount_improvement": Card(
        lambda state, seat: bool(_cheaper_tracks(state, seat)), discount_improvement, _improvement_options
    ),
    "free_wall": one_of("vertex", _wall_places, free_wall),
    "swap_numbers": Card(
        lambda state, seat: len(_swappable(state)) >= 2,
        swap_numbers,
        lambda state, seat: {"hex_a": _swappable(state), "hex_b": _swappable(state)},
    ),
    "grain_harvest": _harvest("grain", "grain_harvest"),
    "ore_harvest": _harvest("ore", "ore_harvest"),
    "cheap_city": one_of("vertex", _cheap_cities, cheap_city),
    "free_roads": Card(_can_place_free, free_roads),
    "free_promotions": one_of("knights", _promotable, free_promotions),
}

RULES = Rules(
    steps={"progress.ask_free_route": ask_free_route, "progress.place_free_route": place_free_route},
    answers={"place_free_route": check_free_route},
)
