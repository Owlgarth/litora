"""How rules talk to the engine.

A rule reads the state and tells the context what happens. It never changes the state itself.
"""

from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from typing import Any, NoReturn, Protocol

from hexgame.engine.apply import apply_event
from hexgame.engine.events import DecisionRequested, DecisionResolved, Event
from hexgame.engine.state import Decision, FlowStep, GameState
from hexgame.engine.words import DecisionKind, ErrorCode, Json, Phase


class Rng(Protocol):
    def draw(self, stream: str, index: int, n: int) -> int:
        """A whole number from 0 to n - 1. It depends only on the seed, the stream and the index."""
        ...


@dataclass(frozen=True, slots=True)
class Problem:
    """Why something is not allowed. `rule` is the ID of the rule, such as BLD-12."""

    code: ErrorCode
    rule: str | None = None
    details: Json = field(default_factory=dict)


class Refusal(Exception):
    def __init__(self, problem: Problem) -> None:
        super().__init__(f"{problem.code} {problem.rule or ''}".strip())
        self.problem = problem


def refuse(code: ErrorCode, rule: str | None = None, **details: Any) -> NoReturn:
    raise Refusal(Problem(code, rule, details))


def require(problem: Problem | None) -> None:
    """Stop here if there is a problem. The same check functions also build the list of legal actions."""
    if problem is not None:
        raise Refusal(problem)


@dataclass(frozen=True, slots=True)
class Question:
    """A decision that a player has to make. With `auto`, the engine answers at once (only one choice is possible)."""

    kind: DecisionKind
    seat: int
    payload: Json
    count: int | None = None
    auto: Json | None = None


type Answers = dict[int, Json]  # by seat


class Context:
    def __init__(self, state: GameState, rng: Rng) -> None:
        self.state = state
        self.rng = rng
        self.events: list[Event] = []
        self.flow = [FlowStep(step.step, dict(step.data)) for step in state.flow]

    def emit(self, event: Event) -> None:
        """Something happened. The state changes at once."""
        apply_event(self.state, event)
        self.events.append(event)

    def then(self, step: str, **data: Any) -> None:
        """Run this step next. If a rule calls it several times, the last call runs first."""
        self.flow.append(FlowStep(step, data))

    def ask(self, questions: Iterable[Question], step: str, **data: Any) -> None:
        """Ask one or more players at the same time (TRN-10). `step` runs with their answers when all have answered.

        Without any question, the step runs with no answers.
        """
        self.then(step, **data)
        batch = f"b:{self.state.counters.get('batch', 0) + 1}"
        for question in questions:
            number = self.state.counters.get("decision", 0) + 1
            decision = f"d:{number}"
            self.emit(
                DecisionRequested(decision, batch, question.kind, question.seat, question.payload, question.count)
            )
            if question.auto is not None:
                self.emit(DecisionResolved(decision, question.kind, question.seat, question.auto, auto=True))


type CommandHandler = Callable[[Context, int, Any], None]
type StepHandler = Callable[[Context, Json, Answers], None]
type AnswerCheck = Callable[[GameState, Decision, Json], Problem | None]


@dataclass(frozen=True, slots=True)
class Rules:
    """What one file in engine/rules/ adds to the game. engine/rules/__init__.py lists all of them."""

    # Command kind -> the phases in which it is allowed, and the function that does it.
    commands: dict[str, tuple[tuple[Phase, ...], CommandHandler]] = field(default_factory=dict)
    # Commands that also other players than the active one may send.
    for_everyone: tuple[str, ...] = ()
    # Name of a step -> the function that does it.
    steps: dict[str, StepHandler] = field(default_factory=dict)
    # Kind of a decision -> the function that checks an answer.
    answers: dict[DecisionKind, AnswerCheck] = field(default_factory=dict)
    # Runs after every command and every step, for things that depend on the whole position.
    after_change: tuple[Callable[[Context], None], ...] = ()
    # Kind of a system command -> the function that does it. Only the server sends them.
    system: dict[str, Callable[[Context, Any], None]] = field(default_factory=dict)
    # What this file adds to the legal actions of a player. Only asked while no decision is open and the game goes on.
    legal: Callable[[GameState, int], Json] | None = None
