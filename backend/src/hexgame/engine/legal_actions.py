"""What a player can do now (LA-1 to LA-3).

Every file with rules adds its own part. It uses the same checks as the commands, so both always agree.
"""

from hexgame.engine.rules import RULES
from hexgame.engine.state import GameState
from hexgame.engine.words import Json


def legal_actions(state: GameState, seat: int) -> Json:
    result: Json = {
        "decisions": [
            {"id": decision.id, "kind": decision.kind, "payload": decision.payload}
            for decision in state.pending
            if decision.seat == seat and decision.answer is None
        ],
        "can_roll": False,
        "can_end_turn": False,
        "end_turn_blockers": [],
        "setup": None,
        "playable_cards": [],
        "discardable_progress_cards": [],
        "trade": None,
    }
    if state.pending or state.turn.phase == "GAME_OVER":
        return result
    for rules in RULES:
        for key, value in (rules.legal(state, seat) if rules.legal else {}).items():
            # Several files add to the same entry, for example to `build`
            result[key] = result[key] | value if isinstance(result.get(key), dict) else value
    return result
