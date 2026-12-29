"""Handlers for the events of knights and of the attack."""

from collections.abc import Callable
from typing import Any

from hexgame.engine.apply.tools import knight_kind, move, return_piece, take_piece
from hexgame.engine.events import (
    BarbarianAttackResolved,
    BarbarianAttackStarted,
    CityPillaged,
    DefenderRewarded,
    KnightActivated,
    KnightDeactivated,
    KnightDisplaced,
    KnightMoved,
    KnightPlaced,
    KnightPromoted,
    KnightRecruited,
    KnightRemoved,
    KnightsActivatedAll,
    KnightsDeactivatedAll,
)
from hexgame.engine.state import GameState, Knight


def _count_id(state: GameState, seat: int, knight_id: str) -> None:
    """Remember the number of a new knight, so that it is never used again."""
    state.counters[f"knight:{seat}"] = int(knight_id.rsplit(":", 1)[1])


def knight_recruited(state: GameState, event: KnightRecruited) -> None:
    """Put a new, inactive knight of level 1 on the board (KN-10)."""
    move(state, event.cost, event.seat, None)
    take_piece(state, event.seat, "knight_1")
    state.board.knights[state.topo.vertex_index[event.vertex]] = Knight(event.knight_id, event.seat, 1)
    _count_id(state, event.seat, event.knight_id)


def knight_promoted(state: GameState, event: KnightPromoted) -> None:
    """Exchange the piece. The knight keeps its ID and stays active or inactive (KN-12, KN-14)."""
    move(state, event.cost, event.seat, None)
    knight = state.board.knights[state.topo.vertex_index[event.vertex]]
    return_piece(state, event.seat, knight_kind(knight.level))
    take_piece(state, event.seat, knight_kind(event.level))
    knight.level = event.level
    state.turn.promoted_knights.append(event.knight_id)


def knight_activated(state: GameState, event: KnightActivated) -> None:
    move(state, event.cost, event.seat, None)
    # rule: KN-20. It does not join `eligible_knights`: it may act from the next turn on.
    state.board.knights[state.topo.vertex_index[event.vertex]].active = True


def knights_activated_all(state: GameState, event: KnightsActivatedAll) -> None:
    for knight in state.board.knights.values():
        if knight.id in event.knight_ids:
            knight.active = True


def knight_deactivated(state: GameState, event: KnightDeactivated) -> None:
    """The knight has acted. Active again, it still cannot act twice in one turn (KN-21)."""
    state.board.knights[state.topo.vertex_index[event.vertex]].active = False
    if event.knight_id in state.turn.eligible_knights:
        state.turn.eligible_knights.remove(event.knight_id)


def knight_moved(state: GameState, event: KnightMoved) -> None:
    knight = state.board.knights.pop(state.topo.vertex_index[event.from_vertex])
    state.board.knights[state.topo.vertex_index[event.to_vertex]] = knight


def knight_displaced(state: GameState, event: KnightDisplaced) -> None:
    """The knight waits beside the board until its owner has a new place for it (KN-33)."""
    state.displaced_knight = state.board.knights.pop(state.topo.vertex_index[event.vertex])


def knight_placed(state: GameState, event: KnightPlaced) -> None:
    """Put a displaced knight back on the board, or a new one that a card brings."""
    if event.reason == "relocated":
        # rule: KN-33. The piece never went back to the supply.
        state.displaced_knight = None
    else:
        take_piece(state, event.seat, knight_kind(event.level))
        _count_id(state, event.seat, event.knight_id)
    knight = Knight(event.knight_id, event.seat, event.level, event.active)
    state.board.knights[state.topo.vertex_index[event.vertex]] = knight


def knight_removed(state: GameState, event: KnightRemoved) -> None:
    """Return a knight to the supply: a displaced one without a place, or one that a card takes off the board."""
    if event.reason == "no_place":
        state.displaced_knight = None
    else:
        del state.board.knights[state.topo.vertex_index[event.vertex]]
    return_piece(state, event.seat, knight_kind(event.level))


def city_pillaged(state: GameState, event: CityPillaged) -> None:
    """Turn a City into a Village. A laid-down City keeps its piece on the board (BAR-10, BAR-12)."""
    building = state.board.buildings[state.topo.vertex_index[event.vertex]]
    building.kind = "settlement"
    building.laid_down = event.laid_down
    if not event.laid_down:
        return_piece(state, event.seat, "city")
        take_piece(state, event.seat, "settlement")


def defender_rewarded(state: GameState, event: DefenderRewarded) -> None:
    state.players[event.seat].defender_tokens += 1


def barbarian_attack_started(state: GameState, event: BarbarianAttackStarted) -> None:
    """BarbarianAttackStarted: an announcement. Nothing has happened to the board yet."""


def barbarian_attack_resolved(state: GameState, event: BarbarianAttackResolved) -> None:
    """Send the fleet back to the start and count the attack (BAR-15)."""
    state.barbarian_position = 0
    state.attacks_count += 1


def knights_deactivated_all(state: GameState, event: KnightsDeactivatedAll) -> None:
    for knight in state.board.knights.values():
        knight.active = False


APPLY: dict[str, Callable[[GameState, Any], None]] = {
    "KnightRecruited": knight_recruited,
    "KnightPromoted": knight_promoted,
    "KnightActivated": knight_activated,
    "KnightsActivatedAll": knights_activated_all,
    "KnightDeactivated": knight_deactivated,
    "KnightMoved": knight_moved,
    "KnightDisplaced": knight_displaced,
    "KnightPlaced": knight_placed,
    "KnightRemoved": knight_removed,
    "CityPillaged": city_pillaged,
    "DefenderRewarded": defender_rewarded,
    "BarbarianAttackStarted": barbarian_attack_started,
    "BarbarianAttackResolved": barbarian_attack_resolved,
    "KnightsDeactivatedAll": knights_deactivated_all,
}
