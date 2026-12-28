"""Handlers for pending decisions and the saved step stack."""

from collections.abc import Callable
from typing import Any

from hexgame.engine.state import Decision, FlowStep, GameState


def decision_requested(state: GameState, event: Any) -> None:
    """DecisionRequested: add the decision and advance its ID counters."""
    state.pending.append(
        Decision(
            id=event.decision_id,
            batch_id=event.batch_id,
            kind=event.kind,
            seat=event.seat,
            payload=event.payload,
            count=event.count,
        )
    )
    decision_number = int(event.decision_id.rsplit(":", 1)[1])
    batch_number = int(event.batch_id.rsplit(":", 1)[1])
    state.counters["decision"] = max(state.counters.get("decision", 0), decision_number)
    state.counters["batch"] = max(state.counters.get("batch", 0), batch_number)


def decision_resolved(state: GameState, event: Any) -> None:
    """DecisionResolved: store the answer on the matching decision."""
    decision = next(decision for decision in state.pending if decision.id == event.decision_id)
    decision.answer = event.answer


def decision_batch_closed(state: GameState, event: Any) -> None:
    """DecisionBatchClosed: remove the answered batch."""
    state.pending.clear()


def flow_changed(state: GameState, event: Any) -> None:
    """FlowChanged: replace the saved stack with the engine's new stack."""
    state.flow = [FlowStep(step["step"], step["data"]) for step in event.flow]


APPLY: dict[str, Callable[[GameState, Any], None]] = {
    "DecisionRequested": decision_requested,
    "DecisionResolved": decision_resolved,
    "DecisionBatchClosed": decision_batch_closed,
    "FlowChanged": flow_changed,
}
