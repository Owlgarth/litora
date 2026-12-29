"""Recruit, promote, activate and use knights (KN-10 to KN-34, SEA-17)."""

from typing import Any

from hexgame.engine.apply.tools import knight_kind
from hexgame.engine.constants import ABILITY_LEVEL, COST_ACTIVATE, COST_PROMOTE, COST_RECRUIT
from hexgame.engine.context import Answers, Context, Problem, Question, Rules, require
from hexgame.engine.events import (
    KnightActivated,
    KnightDeactivated,
    KnightDisplaced,
    KnightMoved,
    KnightPlaced,
    KnightPromoted,
    KnightRecruited,
    KnightRemoved,
)
from hexgame.engine.queries import allowed, is_free, knights_of, reachable, routes_at
from hexgame.engine.rules.places import cost_problem, supply_problem, vertex_of
from hexgame.engine.rules.robber import move_piece, pirate_hexes, robber_hexes
from hexgame.engine.state import Decision, GameState, Knight
from hexgame.engine.words import Cards, ErrorCode, Json

MAX_KNIGHT_LEVEL = 3


def _problem(rule: str, code: ErrorCode = ErrorCode.ILLEGAL_PLACEMENT) -> Problem:
    return Problem(code, rule)


def next_id(state: GameState, seat: int) -> str:
    """The ID of the seat's next new knight. Numbers are never used again."""
    return f"k:{seat}:{state.counters.get(f'knight:{seat}', 0) + 1}"


def own_knight(state: GameState, seat: int, vertex: int) -> Knight | None:
    """The seat's knight on a Crossing, or None."""
    knight = state.board.knights.get(vertex)
    return knight if knight is not None and knight.owner == seat else None


def recruit_problem(state: GameState, seat: int, vertex: int) -> Problem | None:
    """A free Crossing at an own road or ship. The distance rule does not count (KN-10)."""
    if supply_problem(state, seat, "knight_1"):
        return _problem("KN-11", ErrorCode.NO_PIECES_LEFT)
    return recruit_place_problem(state, seat, vertex)


def recruit_place_problem(state: GameState, seat: int, vertex: int) -> Problem | None:
    """Only the place, also used by a card that brings a knight of any level (KN-10)."""
    if not is_free(state, vertex) or not any(routes_at(state, seat, vertex)):
        return _problem("KN-10")
    return None


def promote_problem(state: GameState, seat: int, vertex: int) -> Problem | None:
    """An own knight below the highest level, not yet promoted in this turn (KN-12)."""
    knight = own_knight(state, seat, vertex)
    if knight is None or knight.level >= MAX_KNIGHT_LEVEL or knight.id in state.turn.promoted_knights:
        return _problem("KN-12")
    # rule: CIT-12. Only the highest level needs Statecraft.
    if knight.level + 1 == MAX_KNIGHT_LEVEL and state.players[seat].levels["politics"] < ABILITY_LEVEL:
        return _problem("CIT-12")
    if supply_problem(state, seat, knight_kind(knight.level + 1)):
        return _problem("KN-12", ErrorCode.NO_PIECES_LEFT)
    return None


def activate_problem(state: GameState, seat: int, vertex: int) -> Problem | None:
    """An own knight that is not active (KN-13)."""
    knight = own_knight(state, seat, vertex)
    return _problem("KN-13") if knight is None or knight.active else None


def recruit_knight(ctx: Context, seat: int, command: Any) -> None:
    vertex = vertex_of(ctx.state, command.vertex)
    require(recruit_problem(ctx.state, seat, vertex))
    require(cost_problem(ctx.state, seat, COST_RECRUIT))
    ctx.emit(KnightRecruited(seat, next_id(ctx.state, seat), command.vertex, COST_RECRUIT))


def promote_at(ctx: Context, seat: int, name: Any, cost: Cards) -> None:
    """Promote one knight, also used by a card that does it for free."""
    vertex = vertex_of(ctx.state, name)
    require(promote_problem(ctx.state, seat, vertex))
    require(cost_problem(ctx.state, seat, cost))
    knight = ctx.state.board.knights[vertex]
    ctx.emit(KnightPromoted(seat, knight.id, name, knight.level + 1, cost))


def promote_knight(ctx: Context, seat: int, command: Any) -> None:
    promote_at(ctx, seat, command.vertex, COST_PROMOTE)


def activate_knight(ctx: Context, seat: int, command: Any) -> None:
    vertex = vertex_of(ctx.state, command.vertex)
    require(activate_problem(ctx.state, seat, vertex))
    require(cost_problem(ctx.state, seat, COST_ACTIVATE))
    ctx.emit(KnightActivated(seat, ctx.state.board.knights[vertex].id, command.vertex, COST_ACTIVATE))


def act_problem(state: GameState, seat: int, vertex: int) -> Problem | None:
    """An own active knight that was already active when the action phase began (KN-20, KN-21)."""
    knight = own_knight(state, seat, vertex)
    if knight is None or not knight.active or knight.id not in state.turn.eligible_knights:
        return _problem("KN-20")
    return None


def move_problem(state: GameState, seat: int, start: int, target: int) -> Problem | None:
    """The target is empty and within reach (KN-30, KN-34)."""
    if not is_free(state, target) or target not in reachable(state, seat, start):
        return _problem("KN-30")
    return None


def displace_problem(state: GameState, seat: int, start: int, target: int) -> Problem | None:
    """At the target stands a weaker knight of an opponent, within reach (KN-31)."""
    own, other = state.board.knights[start], state.board.knights.get(target)
    if other is None or other.owner == seat or other.level >= own.level or target not in reachable(state, seat, start):
        return _problem("KN-31")
    return None


def chase_robber_problem(state: GameState, vertex: int) -> Problem | None:
    """The knight stands at the Bandit's Tile, and the Bandit is in the game (KN-32, BAR-16)."""
    return None if _at_hex(state, vertex, state.board.robber_hex) else _problem("KN-32")


def chase_pirate_problem(state: GameState, vertex: int) -> Problem | None:
    """The knight stands at the Corsair's Tile, and the Corsair is in the game (SEA-17)."""
    return None if _at_hex(state, vertex, state.board.pirate_hex) else _problem("SEA-17")


def _at_hex(state: GameState, vertex: int, hex: int | None) -> bool:
    return hex is not None and vertex in state.topo.hex_vertices[hex]


def _go(ctx: Context, seat: int, start: int, target: int) -> None:
    """Move a knight. Acting makes it inactive (KN-21)."""
    names = ctx.state.topo.vertex_ids
    knight = ctx.state.board.knights[start]
    ctx.emit(KnightMoved(seat, knight.id, names[start], names[target]))
    ctx.emit(KnightDeactivated(seat, knight.id, names[target]))


def move_knight(ctx: Context, seat: int, command: Any) -> None:
    start, target = vertex_of(ctx.state, command.from_vertex), vertex_of(ctx.state, command.to_vertex)
    require(act_problem(ctx.state, seat, start))
    require(move_problem(ctx.state, seat, start, target))
    _go(ctx, seat, start, target)


def displace_knight(ctx: Context, seat: int, command: Any) -> None:
    start, target = vertex_of(ctx.state, command.from_vertex), vertex_of(ctx.state, command.to_vertex)
    require(act_problem(ctx.state, seat, start))
    require(displace_problem(ctx.state, seat, start, target))
    push_away(ctx, seat, target)
    _go(ctx, seat, start, target)


def push_away(ctx: Context, by_seat: int, vertex: int) -> None:
    """Take a knight off its Crossing. Its owner finds a new place in the next step (KN-33)."""
    name, knight = ctx.state.topo.vertex_ids[vertex], ctx.state.board.knights[vertex]
    ctx.then("knights.relocate", vertex=name)
    ctx.emit(KnightDisplaced(knight.owner, knight.id, name, by_seat))


def relocate(ctx: Context, data: Json, answers: Answers) -> None:
    """Ask the owner for a new place, once the stronger knight stands on the old one (KN-33)."""
    state, knight = ctx.state, ctx.state.displaced_knight
    assert knight is not None
    old = state.topo.vertex_index[data["vertex"]]
    places = sorted(vertex for vertex in reachable(state, knight.owner, old) if is_free(state, vertex))
    if not places:
        ctx.emit(KnightRemoved(knight.owner, knight.id, data["vertex"], knight.level, "no_place"))
        return
    options = [state.topo.vertex_ids[vertex] for vertex in places]
    auto = {"vertex": options[0]} if len(options) == 1 else None
    question = Question("relocate_displaced_knight", knight.owner, {"options": options}, auto=auto)
    ctx.ask([question], "knights.relocated")


def relocated(ctx: Context, data: Json, answers: Answers) -> None:
    knight = ctx.state.displaced_knight
    assert knight is not None
    # rule: KN-33. It keeps its ID and its level, and stays active or inactive.
    place = answers[knight.owner]["vertex"]
    ctx.emit(KnightPlaced(knight.owner, knight.id, place, knight.level, knight.active, "relocated"))


def check_place(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """The new place is in the list sent with the question (KN-33)."""
    if answer.get("vertex") in decision.payload["options"]:
        return None
    return Problem(ErrorCode.INVALID_PARAMS, "KN-33")


def chase_robber(ctx: Context, seat: int, command: Any) -> None:
    vertex = vertex_of(ctx.state, command.knight_vertex)
    require(act_problem(ctx.state, seat, vertex))
    require(chase_robber_problem(ctx.state, vertex))
    if command.hex not in robber_hexes(ctx.state):
        require(_problem("KN-32"))
    _chase(ctx, seat, vertex, "robber", command.hex)


def chase_pirate(ctx: Context, seat: int, command: Any) -> None:
    vertex = vertex_of(ctx.state, command.knight_vertex)
    require(act_problem(ctx.state, seat, vertex))
    require(chase_pirate_problem(ctx.state, vertex))
    if command.hex not in pirate_hexes(ctx.state):
        require(_problem("SEA-17"))
    _chase(ctx, seat, vertex, "pirate", command.hex)


def _chase(ctx: Context, seat: int, vertex: int, target: str, hex: str) -> None:
    """The knight stays where it is and becomes inactive. Then the player steals as after a 7 (KN-32)."""
    knight = ctx.state.board.knights[vertex]
    ctx.emit(KnightDeactivated(seat, knight.id, ctx.state.topo.vertex_ids[vertex]))
    move_piece(ctx, seat, target, hex, "knight")


def _actions(state: GameState, seat: int) -> Json:
    """What each knight that may act can do now."""
    names = state.topo.vertex_ids
    ready = [vertex for vertex, _ in knights_of(state, seat) if act_problem(state, seat, vertex) is None]
    moves: dict[str, list[str]] = {}
    displaces: dict[str, list[str]] = {}
    for start in ready:
        near = sorted(reachable(state, seat, start))
        if places := [names[target] for target in near if move_problem(state, seat, start, target) is None]:
            moves[names[start]] = places
        if places := [names[target] for target in near if displace_problem(state, seat, start, target) is None]:
            displaces[names[start]] = places
    at_robber = [names[vertex] for vertex in ready if chase_robber_problem(state, vertex) is None]
    at_pirate = [names[vertex] for vertex in ready if chase_pirate_problem(state, vertex) is None]
    return {
        "move": moves,
        "displace": displaces,
        "chase_robber": at_robber,
        "chase_pirate": at_pirate,
        "robber_hexes": robber_hexes(state) if at_robber else [],
        "pirate_hexes": pirate_hexes(state) if at_pirate else [],
    }


def legal(state: GameState, seat: int) -> Json:
    if seat != state.turn.active or state.turn.phase != "ACTION":
        return {}
    names = state.topo.vertex_ids
    return {
        "knights": {
            "recruit": {
                "affordable": cost_problem(state, seat, COST_RECRUIT) is None,
                "vertices": allowed(names, lambda vertex: recruit_problem(state, seat, vertex)),
            },
            "promote": {
                "affordable": cost_problem(state, seat, COST_PROMOTE) is None,
                "vertices": allowed(names, lambda vertex: promote_problem(state, seat, vertex)),
            },
            "activate": {
                "affordable": cost_problem(state, seat, COST_ACTIVATE) is None,
                "vertices": allowed(names, lambda vertex: activate_problem(state, seat, vertex)),
            },
            **_actions(state, seat),
        }
    }


RULES = Rules(
    commands={
        "recruit_knight": (("ACTION",), recruit_knight),
        "promote_knight": (("ACTION",), promote_knight),
        "activate_knight": (("ACTION",), activate_knight),
        "move_knight": (("ACTION",), move_knight),
        "displace_knight": (("ACTION",), displace_knight),
        "chase_robber": (("ACTION",), chase_robber),
        "chase_pirate": (("ACTION",), chase_pirate),
    },
    steps={"knights.relocate": relocate, "knights.relocated": relocated},
    answers={"relocate_displaced_knight": check_place},
    legal=legal,
)
