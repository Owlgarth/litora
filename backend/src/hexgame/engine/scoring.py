"""Compute victory points from the current state (VP-01 and VP-02)."""

from hexgame.engine.constants import (
    VP_CARDS,
    VP_CITY,
    VP_LONGEST_ROUTE,
    VP_MERCHANT,
    VP_METROPOLIS,
    VP_SETTLEMENT,
)
from hexgame.engine.context import Context, Rules
from hexgame.engine.events import GameWon
from hexgame.engine.state import GameState


def vp_breakdown(state: GameState, seat: int) -> dict[str, int]:
    """Return every VP source separately; no points are stored in the state."""
    player = state.players[seat]
    buildings = [building for building in state.board.buildings.values() if building.owner == seat]
    # rule: VP-01 and BAR-12. A laid-down City has kind "settlement" and scores as one.
    settlements = sum(building.kind == "settlement" for building in buildings) * VP_SETTLEMENT
    cities = sum(building.kind == "city" for building in buildings) * VP_CITY
    metropolises = sum(metropolis.owner == seat for metropolis in state.metropolises.values()) * VP_METROPOLIS
    longest_route = (state.longest_route.holder == seat) * VP_LONGEST_ROUTE
    merchant = (state.board.merchant_owner == seat) * VP_MERCHANT
    defender_tokens = player.defender_tokens
    island_bonuses = len(player.island_bonuses) * state.config.island_bonus_vp
    vp_cards = sum(state.cards[card_id] in VP_CARDS for card_id in player.vp_cards)
    return {
        "settlements": settlements,
        "cities": cities,
        "metropolises": metropolises,
        "longest_route": longest_route,
        "merchant": merchant,
        "defender_tokens": defender_tokens,
        "island_bonuses": island_bonuses,
        "vp_cards": vp_cards,
    }


def compute_vp(state: GameState, seat: int) -> int:
    """Derive a seat's points from the state every time (VP-02)."""
    return sum(vp_breakdown(state, seat).values())


def check_victory(ctx: Context) -> None:
    """End the game when the active player reaches the target (VP-10 and VP-11)."""
    state = ctx.state
    if state.turn.number == 0 or state.turn.phase == "GAME_OVER":
        return
    seat = state.turn.active
    points = {other: compute_vp(state, other) for other in range(len(state.players))}
    # rule: VP-11
    if points[seat] >= state.config.vp_target:
        ctx.emit(GameWon(seat, "victory", points))


RULES = Rules(after_change=(check_victory,))
