"""City improvements and the Capitals they bring (CIT-01 to CIT-07, MET-01 to MET-09)."""

from typing import Any

from hexgame.engine.constants import MAX_LEVEL, METROPOLIS_LEVEL, PERMANENT_LEVEL, TRACK_COMMODITY, TRACKS
from hexgame.engine.context import Context, Problem, Rules, refuse, require
from hexgame.engine.events import CityImproved, MetropolisAssigned, MetropolisTransferred
from hexgame.engine.queries import cities
from hexgame.engine.rules.places import cost_problem, vertex_of
from hexgame.engine.state import GameState
from hexgame.engine.words import Cards, ErrorCode, Json, Track


def next_cost(state: GameState, seat: int, track: Track, discount: int = 0) -> Cards:
    """The price of the next level: as many commodities as its number (CIT-03)."""
    number = state.players[seat].levels[track] + 1 - discount
    return {TRACK_COMMODITY[track]: number} if number > 0 else {}


def gives_metropolis(state: GameState, seat: int, track: Track) -> bool:
    """Whether the next level brings a Capital to a City that does not have it yet (MET-02 and MET-03)."""
    level = state.players[seat].levels[track] + 1
    holder = state.metropolises.get(track)
    if holder is None:
        return METROPOLIS_LEVEL <= level <= MAX_LEVEL
    # rule: MET-03 and MET-06. Only the first player at level 5 takes the Capital from somebody else.
    return level == PERMANENT_LEVEL and holder.owner != seat and not holder.permanent


def improve_problem(state: GameState, seat: int, track: Any) -> Problem | None:
    """Check the track, its level and the Cities of the seat. The cost is a separate question."""
    if track not in TRACKS:
        return Problem(ErrorCode.INVALID_PARAMS)
    level = state.players[seat].levels[track] + 1
    if level > MAX_LEVEL:
        return Problem(ErrorCode.LIMIT_REACHED, "CIT-02")
    # rule: CIT-04. A laid-down City does not count.
    if not cities(state, seat):
        return Problem(ErrorCode.ILLEGAL_PLACEMENT, "CIT-04")
    holder = state.metropolises.get(track)
    # rule: MET-05. The holder keeps the Capital on the same City, so level 5 needs no other one.
    keeps_it = holder is not None and holder.owner == seat
    # rule: MET-05. Everybody else needs a City without a Capital, even if the level brings none.
    if level >= METROPOLIS_LEVEL and not keeps_it and not cities(state, seat, without_metropolis=True):
        return Problem(ErrorCode.ILLEGAL_PLACEMENT, "MET-05")
    return None


def improve(ctx: Context, seat: int, track: Any, place: Any, discount: int = 0) -> None:
    """Buy the next level of a track, also used by the card with a lower price."""
    state = ctx.state
    require(improve_problem(state, seat, track))
    gains = gives_metropolis(state, seat, track)
    # rule: MET-09. A City is named if and only if the level brings a Capital.
    if gains != (place is not None):
        refuse(ErrorCode.INVALID_PARAMS, "MET-09")
    if gains and vertex_of(state, place) not in cities(state, seat, without_metropolis=True):
        refuse(ErrorCode.ILLEGAL_PLACEMENT, "MET-04")
    cost = next_cost(state, seat, track, discount)
    require(cost_problem(state, seat, cost))

    level = state.players[seat].levels[track] + 1
    permanent = level == PERMANENT_LEVEL
    holder = state.metropolises.get(track)
    ctx.emit(CityImproved(seat, track, level, cost))
    if gains and holder is not None:
        old_place = state.topo.vertex_ids[holder.vertex]
        ctx.emit(MetropolisTransferred(track, holder.owner, old_place, seat, place, permanent))
    elif gains:
        ctx.emit(MetropolisAssigned(seat, track, place, permanent))
    elif permanent and holder is not None and holder.owner == seat:
        # rule: MET-03 and MET-05. The same City keeps the Capital, from now on for good.
        ctx.emit(MetropolisAssigned(seat, track, state.topo.vertex_ids[holder.vertex], permanent))


def improve_city(ctx: Context, seat: int, command: Any) -> None:
    improve(ctx, seat, command.track, command.metropolis_vertex)


def _legal_track(state: GameState, seat: int, track: Track) -> Json:
    level = state.players[seat].levels[track] + 1
    problem = improve_problem(state, seat, track)
    gains = gives_metropolis(state, seat, track)
    places = cities(state, seat, without_metropolis=True) if gains else []
    return {
        "next_level": level if level <= MAX_LEVEL else None,
        "cost": level,
        "allowed": problem is None,
        "problem": problem.rule if problem else None,
        "affordable": cost_problem(state, seat, next_cost(state, seat, track)) is None,
        "gives_metropolis": gains,
        "metropolis_vertices": [state.topo.vertex_ids[vertex] for vertex in places],
    }


def legal(state: GameState, seat: int) -> Json:
    if seat != state.turn.active or state.turn.phase != "ACTION":
        return {}
    return {"improve": {track: _legal_track(state, seat, track) for track in TRACKS}}


RULES = Rules(commands={"improve_city": (("ACTION",), improve_city)}, legal=legal)
