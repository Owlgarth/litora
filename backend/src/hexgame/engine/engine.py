"""The entrance to the rules. Nobody outside of the engine calls anything else to change a game."""

from dataclasses import dataclass, field

from hexgame.engine.clone import clone
from hexgame.engine.commands import Command, PlayProgressCard, ResolveDecision, SystemCommand
from hexgame.engine.context import Answers, Context, Refusal, Rng, refuse, require
from hexgame.engine.events import DecisionBatchClosed, DecisionResolved, Event, FlowChanged
from hexgame.engine.rules import RULES
from hexgame.engine.state import GameState
from hexgame.engine.words import ErrorCode, Json

COMMANDS = {kind: entry for rules in RULES for kind, entry in rules.commands.items()}
FOR_EVERYONE = {kind for rules in RULES for kind in rules.for_everyone}
STEPS = {name: step for rules in RULES for name, step in rules.steps.items()}
ANSWERS = {kind: check for rules in RULES for kind, check in rules.answers.items()}
SYSTEM = {kind: handler for rules in RULES for kind, handler in rules.system.items()}
AFTER_CHANGE = [function for rules in RULES for function in rules.after_change]


@dataclass(frozen=True, slots=True)
class Done:
    state: GameState  # a new state. The one that was passed in stays as it was
    events: list[Event]


@dataclass(frozen=True, slots=True)
class Rejected:
    code: ErrorCode
    rule: str | None = None
    details: Json = field(default_factory=dict)


def handle_command(state: GameState, seat: int, command: Command, rng: Rng) -> Done | Rejected:
    ctx = Context(clone(state), rng)
    try:
        if state.turn.phase == "GAME_OVER":
            refuse(ErrorCode.GAME_OVER)
        if isinstance(command, ResolveDecision):
            _answer(ctx, seat, command)
        else:
            _command(ctx, seat, command)
        advance(ctx)
    except Refusal as refusal:
        problem = refusal.problem
        return Rejected(problem.code, problem.rule, problem.details)
    return Done(ctx.state, ctx.events)


def handle_system_command(state: GameState, command: SystemCommand, rng: Rng) -> Done | Rejected:
    ctx = Context(clone(state), rng)
    try:
        if state.turn.phase == "GAME_OVER":
            refuse(ErrorCode.GAME_OVER)
        SYSTEM[command.kind](ctx, command)
        advance(ctx)
    except Refusal as refusal:
        problem = refusal.problem
        return Rejected(problem.code, problem.rule, problem.details)
    return Done(ctx.state, ctx.events)


def _command(ctx: Context, seat: int, command: Command) -> None:
    turn = ctx.state.turn
    if ctx.state.pending:
        refuse(ErrorCode.DECISION_PENDING)
    if command.kind not in COMMANDS:
        refuse(ErrorCode.WRONG_PHASE, reason="this command does not exist yet")
    phases, handler = COMMANDS[command.kind]
    if seat != turn.active and command.kind not in FOR_EVERYONE:
        refuse(ErrorCode.NOT_YOUR_TURN)
    if turn.phase not in phases:
        refuse(ErrorCode.WRONG_PHASE)
    if isinstance(command, PlayProgressCard) and _has_boolean(command.params):
        refuse(ErrorCode.INVALID_PARAMS)
    handler(ctx, seat, command)


def _answer(ctx: Context, seat: int, command: ResolveDecision) -> None:
    if _has_boolean(command.payload):
        refuse(ErrorCode.INVALID_PARAMS)
    for decision in ctx.state.pending:
        if decision.id == command.decision_id and decision.seat == seat and decision.answer is None:
            require(ANSWERS[decision.kind](ctx.state, decision, command.payload))
            ctx.emit(DecisionResolved(decision.id, decision.kind, seat, command.payload))
            return
    refuse(ErrorCode.UNKNOWN_DECISION)


def _has_boolean(values: Json) -> bool:
    """In Python, True counts as the number 1. No answer needs a boolean, apart from the two for saying no."""
    return any(type(value) is bool for name, value in values.items() if name not in ("forfeit", "skip"))


def advance(ctx: Context) -> None:
    """Go on until a player has to do something, then save what is left to do."""
    while True:
        for function in AFTER_CHANGE:
            function(ctx)
        if ctx.state.turn.phase == "GAME_OVER":
            ctx.flow.clear()
            break
        pending = ctx.state.pending
        if any(decision.answer is None for decision in pending):
            break
        answers: Answers = {decision.seat: decision.answer for decision in pending if decision.answer is not None}
        if pending:
            ctx.emit(DecisionBatchClosed(pending[0].batch_id))
        if not ctx.flow:
            break
        step = ctx.flow.pop()
        STEPS[step.step](ctx, step.data, answers)
    if ctx.flow != ctx.state.flow:
        ctx.emit(FlowChanged([{"step": step.step, "data": step.data} for step in ctx.flow]))
