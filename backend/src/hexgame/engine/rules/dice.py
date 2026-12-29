"""Rolling the dice, resolving their events, and ending turns."""

from typing import Any, cast

from hexgame.engine.constants import EVENT_DIE
from hexgame.engine.context import Answers, Context, Rules, refuse
from hexgame.engine.events import BarbarianAdvanced, DiceRolled, PhaseStarted, TradeCancelled, TurnEnded, TurnStarted
from hexgame.engine.queries import knights_of, turn_order
from hexgame.engine.rules.progress import over_limit
from hexgame.engine.state import GameState
from hexgame.engine.words import ErrorCode, Json, Track


def roll_dice(ctx: Context, seat: int, command: Any) -> None:
    """Roll the Omen and Plain dice, then resolve all three dice (DIC-01)."""
    number = ctx.state.counters.get("roll", 0) + 1
    marked = ctx.rng.draw("roll:marked", number, 6) + 1
    plain = ctx.rng.draw("roll:plain", number, 6) + 1
    roll(ctx, seat, marked, plain, chosen=False)


def roll(ctx: Context, seat: int, marked: int, plain: int, *, chosen: bool) -> None:
    """Roll the Event die and queue event resolution before production (TRN-03)."""
    number = ctx.state.counters.get("roll", 0) + 1
    event = EVENT_DIE[ctx.rng.draw("roll:event", number, 6)]
    ctx.emit(DiceRolled(seat, marked, plain, event, number, chosen))
    ctx.then("dice.number", seat=seat, marked=marked, plain=plain)
    ctx.then("dice.event", seat=seat, marked=marked, event=event)


def dice_event(ctx: Context, data: Json, answers: Answers) -> None:
    """Resolve the Event die before the production number (TRN-03)."""
    marked = cast(int, data["marked"])
    event = cast(str, data["event"])
    if event == "ship":
        # rule: DIC-03. The fleet advances, and attacks at the end of its track.
        position = ctx.state.barbarian_position + 1
        ctx.emit(BarbarianAdvanced(position))
        if position == ctx.state.config.barbarian_track_length:
            ctx.then("barbarians.attack")
        return

    track = cast(Track, event)
    # rule: DIC-04. Only players at level 1 or higher can draw through a gate.
    drawers = [
        other
        for other in turn_order(ctx.state)
        if ctx.state.players[other].levels[track] >= 1 and marked <= ctx.state.players[other].levels[track] + 1
    ]
    # The last step put on the stack runs first: draws in turn order, then the limit (DIC-05).
    ctx.then("progress.limit")
    for other in reversed(drawers):
        ctx.then("progress.draw", seat=other, track=track)


def dice_number(ctx: Context, data: Json, answers: Answers) -> None:
    """Start production or the seven resolution, leaving the action phase last."""
    seat = cast(int, data["seat"])
    total = cast(int, data["marked"]) + cast(int, data["plain"])
    ctx.then("dice.action", seat=seat)
    if total == 7:
        # rule: ROB-01. A seven produces no cards.
        ctx.emit(PhaseStarted("SEVEN", seat))
        ctx.then("robber.seven", seat=seat)
    else:
        ctx.emit(PhaseStarted("PRODUCTION", seat))
        ctx.then("production.produce", seat=seat, number=total)


def dice_action(ctx: Context, data: Json, answers: Answers) -> None:
    """Begin the action phase with the active player's active knights (TRN-05)."""
    seat = cast(int, data["seat"])
    ready = [knight.id for _, knight in knights_of(ctx.state, seat) if knight.active]
    ctx.emit(PhaseStarted("ACTION", seat, ready))


def finish_turn(ctx: Context, seat: int) -> None:
    """End this turn and start the next player's turn (TRN-06 to TRN-08)."""
    order = turn_order(ctx.state)
    next_seat = order[(order.index(seat) + 1) % len(order)]
    number = ctx.state.turn.number
    # rule: TRD-13 and TRN-07. All unused offers close before the turn ends.
    for offer in list(ctx.state.trade_offers.values()):
        ctx.emit(TradeCancelled(offer.id, "turn_ended"))
    ctx.emit(TurnEnded(number, seat))
    ctx.emit(TurnStarted(number + 1, next_seat))


def end_turn(ctx: Context, seat: int, command: Any) -> None:
    """End the active player's action phase."""
    # rule: TRN-06. The active player first discards down to the limit of progress cards.
    if over_limit(ctx.state, seat):
        refuse(ErrorCode.LIMIT_REACHED, "TRN-06")
    finish_turn(ctx, seat)


def legal(state: GameState, seat: int) -> Json:
    if seat != state.turn.active:
        return {}
    if state.turn.phase == "TURN_START":
        return {"can_roll": True}
    if state.turn.phase == "ACTION":
        return {"can_end_turn": True}
    return {}


RULES = Rules(
    commands={
        "roll_dice": (("TURN_START",), roll_dice),
        "end_turn": (("ACTION",), end_turn),
    },
    steps={
        "dice.event": dice_event,
        "dice.number": dice_number,
        "dice.action": dice_action,
    },
    legal=legal,
)
