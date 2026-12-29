"""The attack of the raider fleet, its losses and its rewards (BAR-03 to BAR-17)."""

from typing import Literal

from hexgame.engine.constants import TRACKS
from hexgame.engine.context import Answers, Context, Problem, Question, Rules
from hexgame.engine.events import (
    BarbarianAttackResolved,
    BarbarianAttackStarted,
    CityPillaged,
    CityWallRemoved,
    DefenderRewarded,
    KnightsDeactivatedAll,
    PirateActivated,
    RobberActivated,
)
from hexgame.engine.queries import cities, knights_of, turn_order
from hexgame.engine.state import Decision, GameState
from hexgame.engine.words import ErrorCode, Json


def strength(state: GameState) -> int:
    """All Cities on the board, also those with a Capital. Laid-down ones do not count (BAR-03)."""
    return sum(len(cities(state, seat)) for seat in range(len(state.players)))


def contributions(state: GameState) -> dict[int, int]:
    """The levels of each player's active knights (BAR-04)."""
    return {
        seat: sum(knight.level for _, knight in knights_of(state, seat) if knight.active)
        for seat in range(len(state.players))
    }


def attack(ctx: Context, data: Json, answers: Answers) -> None:
    """Compare the strengths. The defenders win a tie (BAR-05)."""
    raiders, defenders = strength(ctx.state), contributions(ctx.state)
    if raiders > sum(defenders.values()):
        _raiders_win(ctx, raiders, defenders)
    else:
        _defenders_win(ctx, raiders, defenders)


def _announce(
    ctx: Context,
    raiders: int,
    defenders: dict[int, int],
    winner: Literal["barbarians", "players"],
    *,
    losing: list[int],
    rewarded: int | None,
    drawing: list[int],
) -> None:
    """Everybody sees the result before somebody has to choose a City or a deck (BAR-17)."""
    first = ctx.state.attacks_count == 0
    ctx.emit(BarbarianAttackStarted(raiders, defenders, winner, losing, rewarded, drawing, first))


def _raiders_win(ctx: Context, raiders: int, defenders: dict[int, int]) -> None:
    """The weakest players who can lose a City choose one, all at the same time (BAR-09)."""
    state = ctx.state
    # rule: BAR-08. A player whose only Cities have a Capital is safe and does not count for the lowest.
    at_risk = [seat for seat in turn_order(state) if cities(state, seat, without_metropolis=True)]
    lowest = min((defenders[seat] for seat in at_risk), default=0)
    by_seat = [defenders[seat] for seat in sorted(defenders)]
    losing = [seat for seat in at_risk if defenders[seat] == lowest]
    _announce(ctx, raiders, defenders, "barbarians", losing=losing, rewarded=None, drawing=[])
    questions = []
    for seat in losing:
        options = [state.topo.vertex_ids[vertex] for vertex in cities(state, seat, without_metropolis=True)]
        payload = {"options": options, "strength": raiders, "contributions": by_seat}
        auto = {"vertex": options[0]} if len(options) == 1 else None
        questions.append(Question("choose_pillaged_city", seat, payload, auto=auto))
    ctx.ask(questions, "barbarians.pillage", strength=raiders, contributions=by_seat)


def _defenders_win(ctx: Context, raiders: int, defenders: dict[int, int]) -> None:
    """The best defender gets a Laurel. Several best ones draw progress cards (BAR-13, BAR-14)."""
    by_seat = [defenders[seat] for seat in sorted(defenders)]
    highest = max(by_seat)
    # rule: BAR-13. Without any active knight, nobody is rewarded.
    best = [seat for seat in turn_order(ctx.state) if highest > 0 and defenders[seat] == highest]
    alone = best[0] if len(best) == 1 else None
    drawing = best if len(best) > 1 else []
    _announce(ctx, raiders, defenders, "players", losing=[], rewarded=alone, drawing=drawing)
    ctx.then("barbarians.end", strength=raiders, contributions=by_seat, rewarded=alone, drawing=drawing)
    if drawing:
        # The last step put on the stack runs first: the draws in turn order, then the limit (DIC-07).
        ctx.then("progress.limit")
        for seat in reversed(drawing):
            ctx.then("barbarians.ask_deck", seat=seat)


def ask_deck(ctx: Context, data: Json, answers: Answers) -> None:
    """One of the best defenders chooses a deck that still has cards (BAR-14)."""
    decks = [track for track in TRACKS if ctx.state.decks[track]]
    if not decks:
        return
    auto = {"track": decks[0]} if len(decks) == 1 else None
    question = Question("choose_progress_deck", data["seat"], {"non_empty_decks": decks}, auto=auto)
    ctx.ask([question], "barbarians.draw")


def draw(ctx: Context, data: Json, answers: Answers) -> None:
    for seat, answer in answers.items():
        ctx.then("progress.draw", seat=seat, track=answer["track"])


def pillage(ctx: Context, data: Json, answers: Answers) -> None:
    """Turn the chosen Cities into Villages, in turn order (BAR-09, BAR-10)."""
    topo, pillaged = ctx.state.topo, []
    for seat in turn_order(ctx.state):
        if seat not in answers:
            continue
        name = answers[seat]["vertex"]
        # rule: WAL-04. The Rampart goes back to the supply together with the City.
        if ctx.state.board.buildings[topo.vertex_index[name]].wall:
            ctx.emit(CityWallRemoved(seat, name))
        # rule: BAR-12. Without a Village in the supply, the City piece stays and is laid down.
        ctx.emit(CityPillaged(seat, name, laid_down=ctx.state.players[seat].supply["settlement"] == 0))
        pillaged.append({"seat": seat, "vertex": name})
    _resolve(ctx, data, "barbarians", pillaged=pillaged, rewarded=None, drawing=[])


def end(ctx: Context, data: Json, answers: Answers) -> None:
    """Close an attack that the defenders won, after all draws."""
    if data["rewarded"] is not None:
        ctx.emit(DefenderRewarded(data["rewarded"]))
    _resolve(ctx, data, "players", pillaged=[], rewarded=data["rewarded"], drawing=data["drawing"])


def _resolve(
    ctx: Context,
    data: Json,
    winner: Literal["barbarians", "players"],
    *,
    pillaged: list[Json],
    rewarded: int | None,
    drawing: list[int],
) -> None:
    """Announce the result, and start again with a fleet at 0 and inactive knights (BAR-15 to BAR-17)."""
    # The strengths are the ones from before the losses.
    defenders = dict(enumerate(data["contributions"]))
    ctx.emit(BarbarianAttackResolved(data["strength"], defenders, winner, pillaged, rewarded, drawing))
    ctx.emit(KnightsDeactivatedAll())
    board, names = ctx.state.board, ctx.state.topo.hex_ids
    # rule: BAR-16. The Bandit and the Corsair enter the game after the first attack.
    if ctx.state.attacks_count == 1:
        ctx.emit(RobberActivated(names[board.robber_entry_hex]))
        ctx.emit(PirateActivated(names[board.pirate_entry_hex]))


def check_city(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """The City is in the list sent with the question (BAR-09)."""
    if answer.get("vertex") in decision.payload["options"]:
        return None
    return Problem(ErrorCode.INVALID_PARAMS, "BAR-09")


def check_deck(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """The deck is in the list sent with the question (BAR-14)."""
    if answer.get("track") in decision.payload["non_empty_decks"]:
        return None
    return Problem(ErrorCode.INVALID_PARAMS, "BAR-14")


RULES = Rules(
    steps={
        "barbarians.attack": attack,
        "barbarians.pillage": pillage,
        "barbarians.ask_deck": ask_deck,
        "barbarians.draw": draw,
        "barbarians.end": end,
    },
    answers={"choose_pillaged_city": check_city, "choose_progress_deck": check_deck},
)
