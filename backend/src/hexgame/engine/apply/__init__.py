"""Apply events to a state; unknown events are programming errors."""

from hexgame.engine.apply import turns
from hexgame.engine.events import Event
from hexgame.engine.state import GameState

APPLY = dict(turns.APPLY)


def apply_event(state: GameState, event: Event) -> None:
    """Apply one event and advance the event sequence."""
    APPLY[event.type](state, event)
    state.seq += 1
