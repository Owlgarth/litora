"""Build and move ships, reveal uncharted Tiles and choose gold (SEA-05 to SEA-15, SEA-35 to SEA-37)."""

from typing import Any

from hexgame.engine.constants import COST_SHIP, RESOURCES
from hexgame.engine.context import Answers, Context, Problem, Question, Rules, require
from hexgame.engine.events import DiscoveryRewardGranted, GoldChosen, HexDiscovered, ShipBuilt, ShipMoved
from hexgame.engine.queries import (
    allowed,
    bank_resources,
    has,
    hex_resource,
    own_building,
    routes_at,
    taken_by_opponent,
    total,
    valid_cards,
)
from hexgame.engine.rules.places import cost_problem, edge_of, supply_problem
from hexgame.engine.state import Decision, GameState
from hexgame.engine.words import ErrorCode, Json


def _problem(rule: str, code: ErrorCode = ErrorCode.ILLEGAL_PLACEMENT) -> Problem:
    return Problem(code, rule)


def _at_pirate(state: GameState, edge: int) -> bool:
    pirate = state.board.pirate_hex
    return pirate is not None and edge in state.topo.hex_edges[pirate]


def ship_problem(state: GameState, seat: int, edge: int, without: int | None = None) -> Problem | None:
    """Check the Path rules for a ship. `without` is the ship that moves, so it does not count (SEA-11)."""
    if edge in state.board.routes or not state.topo.edge_is_sea[edge]:
        return _problem("SEA-06")
    if _at_pirate(state, edge):
        return _problem("SEA-19")
    for vertex in state.topo.edge_vertices[edge]:
        if own_building(state, seat, vertex):
            return None
        # rule: SEA-06 and KN-40. An opponent's piece blocks this Crossing, not the Path.
        if taken_by_opponent(state, seat, vertex):
            continue
        # rule: SEA-07. Only another ship, never a road alone, continues a ship.
        if any(kind == "ship" and other != without for other, kind in routes_at(state, seat, vertex)):
            return None
    return _problem("SEA-06")


def leave_problem(state: GameState, seat: int, edge: int) -> Problem | None:
    """Whether a ship may leave its Path (SEA-10)."""
    piece = state.board.routes.get(edge)
    if piece is None or piece.owner != seat or piece.kind != "ship" or edge in state.turn.built_ships:
        return _problem("SEA-10")
    if _at_pirate(state, edge):
        return _problem("SEA-19")
    loose = False
    for vertex in state.topo.edge_vertices[edge]:
        if any(other != edge for other, _ in routes_at(state, seat, vertex)):
            continue
        knight = state.board.knights.get(vertex)
        # rule: SEA-10d. This Warden would lose its last road or ship.
        if knight is not None and knight.owner == seat:
            return _problem("SEA-10")
        loose = loose or not own_building(state, seat, vertex)
    # rule: SEA-10c. One end has to be free of own pieces.
    return None if loose else _problem("SEA-10")


def build_ship(ctx: Context, seat: int, command: Any) -> None:
    edge = edge_of(ctx.state, command.edge)
    require(supply_problem(ctx.state, seat, "ship"))
    require(ship_problem(ctx.state, seat, edge))
    require(cost_problem(ctx.state, seat, COST_SHIP))
    ctx.emit(ShipBuilt(seat, command.edge, COST_SHIP))
    discover(ctx, seat, edge)


def move_ship(ctx: Context, seat: int, command: Any) -> None:
    old, new = edge_of(ctx.state, command.from_edge), edge_of(ctx.state, command.to_edge)
    if ctx.state.turn.ship_moved:
        require(_problem("SEA-12", ErrorCode.LIMIT_REACHED))
    require(leave_problem(ctx.state, seat, old))
    require(ship_problem(ctx.state, seat, new, without=old))
    ctx.emit(ShipMoved(seat, command.from_edge, command.to_edge))
    discover(ctx, seat, new)


def discover(ctx: Context, seat: int, edge: int) -> None:
    """Reveal every uncharted Tile that a new road or ship reaches, and reward its owner (SEA-35, SEA-37)."""
    state, board, topo = ctx.state, ctx.state.board, ctx.state.topo
    # rule: SEA-35. Reaching a corner is enough. The Tile does not have to lie beside the Path.
    reached = {hex for vertex in topo.edge_vertices[edge] for hex in topo.vertex_hexes[vertex]}
    gold = []
    for hex in sorted(reached):
        if board.hex_discovered[hex]:
            continue
        name = topo.hex_ids[hex]
        ctx.emit(HexDiscovered(name, board.hex_terrain[hex], board.hex_number[hex], seat))
        if not state.config.discovery_reward:
            continue
        if board.hex_terrain[hex] == "gold":
            gold.append(name)
        # rule: SEA-37. The Wasteland and an empty bank give nothing.
        elif (resource := hex_resource(state, hex)) and state.bank.get(resource, 0):
            ctx.emit(DiscoveryRewardGranted(seat, name, {resource: 1}))
    # The last step put on the stack runs first, so the choices follow the order of the Tiles.
    for name in reversed(gold):
        ctx.then("sea.ask_gold", seat=seat, hex=name)


def ask_gold(ctx: Context, data: Json, answers: Answers) -> None:
    """The reward of a Gold Field is a resource of the player's choice (SEA-37)."""
    if bank_resources(ctx.state):
        payload = {"count": 1, "hex": data["hex"]}
        ctx.ask([Question("choose_gold_resources", data["seat"], payload, 1)], "sea.gold_chosen")


def gold_chosen(ctx: Context, data: Json, answers: Answers) -> None:
    for seat, answer in answers.items():
        ctx.emit(GoldChosen(seat, answer["resources"], "discovery"))


def check_gold(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """Exactly `count` resources that the bank has, and no commodities (SEA-15)."""
    cards = valid_cards(answer.get("resources"), RESOURCES)
    if cards is None or total(cards) != decision.payload["count"]:
        return _problem("SEA-15", ErrorCode.INVALID_PARAMS)
    if not has(state.bank, cards):
        return _problem("SEA-15", ErrorCode.INSUFFICIENT_RESOURCES)
    return None


def _ship_moves(state: GameState, seat: int) -> dict[str, list[str]]:
    """Where each ship can go. Ships that cannot go anywhere are left out."""
    if state.turn.ship_moved:
        return {}
    names, moves = state.topo.edge_ids, {}
    for old in sorted(state.board.routes):
        if leave_problem(state, seat, old) is None and (places := _places(state, seat, without=old)):
            moves[names[old]] = places
    return moves


def _places(state: GameState, seat: int, without: int | None = None) -> list[str]:
    return allowed(state.topo.edge_ids, lambda edge: ship_problem(state, seat, edge, without))


def legal(state: GameState, seat: int) -> Json:
    if seat != state.turn.active or state.turn.phase != "ACTION":
        return {}
    in_supply = supply_problem(state, seat, "ship") is None
    return {
        "build": {
            "ship": {
                "affordable": cost_problem(state, seat, COST_SHIP) is None,
                "edges": _places(state, seat) if in_supply else [],
            }
        },
        "move_ship": _ship_moves(state, seat),
    }


RULES = Rules(
    commands={"build_ship": (("ACTION",), build_ship), "move_ship": (("ACTION",), move_ship)},
    steps={"sea.ask_gold": ask_gold, "sea.gold_chosen": gold_chosen},
    answers={"choose_gold_resources": check_gold},
    legal=legal,
)
