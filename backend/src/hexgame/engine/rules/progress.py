"""Draw progress cards, and keep hands within their limit (DIC-04 to DIC-07)."""

from typing import Any

from hexgame.engine.constants import PROGRESS_HAND_LIMIT, VP_CARDS, track_of
from hexgame.engine.context import Answers, Context, Problem, Question, Rules, require
from hexgame.engine.events import ProgressCardDiscarded, ProgressCardDrawn, VpCardRevealed
from hexgame.engine.queries import turn_order
from hexgame.engine.state import Decision, GameState
from hexgame.engine.words import ErrorCode, Json


def over_limit(state: GameState, seat: int) -> int:
    """How many progress cards the seat holds above the limit. VP cards lie open and do not count (DIC-07)."""
    return max(0, len(state.players[seat].progress_hand) - PROGRESS_HAND_LIMIT)


def draw(ctx: Context, data: Json, answers: Answers) -> None:
    """Take the top card of a deck. An empty deck gives nothing (DIC-05)."""
    seat, track = data["seat"], data["track"]
    deck = ctx.state.decks[track]
    if not deck:
        return
    card = deck[0]
    kind = ctx.state.cards[card]
    # rule: DIC-06. A VP card is shown to everyone and never reaches the hand.
    event = VpCardRevealed if kind in VP_CARDS else ProgressCardDrawn
    ctx.emit(event(seat, track, card, kind))


def limit(ctx: Context, data: Json, answers: Answers) -> None:
    """Everybody above the limit discards at the same time (DIC-07, TRN-10)."""
    state = ctx.state
    questions = [
        Question("discard_progress_cards", seat, {"count": count}, count)
        for seat in turn_order(state)
        # rule: DIC-07. The active player has time until the end of the turn.
        if seat != state.turn.active and (count := over_limit(state, seat))
    ]
    ctx.ask(questions, "progress.discarded")


def discarded(ctx: Context, data: Json, answers: Answers) -> None:
    for seat in turn_order(ctx.state):
        if seat in answers:
            for card in answers[seat]["card_ids"]:
                _discard(ctx, seat, card)


def _discard(ctx: Context, seat: int, card: str) -> None:
    ctx.emit(ProgressCardDiscarded(seat, track_of(card), card, ctx.state.cards[card]))


def check_card_ids(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """Exactly `count` different cards from the player's own hand (DIC-07)."""
    cards, hand = answer.get("card_ids"), state.players[decision.seat].progress_hand
    if (
        not isinstance(cards, list)
        or len(cards) != decision.payload["count"]
        or any(card not in hand for card in cards)
        or len(set(cards)) != len(cards)
    ):
        return Problem(ErrorCode.INVALID_PARAMS, "DIC-07")
    return None


def discard_problem(state: GameState, seat: int, card: Any) -> Problem | None:
    """The active player may only discard an own card, and only above the limit (DIC-07)."""
    if card not in state.players[seat].progress_hand:
        return Problem(ErrorCode.INVALID_PARAMS, "DIC-07")
    if not over_limit(state, seat):
        return Problem(ErrorCode.LIMIT_REACHED, "DIC-07")
    return None


def discard_progress_card(ctx: Context, seat: int, command: Any) -> None:
    require(discard_problem(ctx.state, seat, command.card_id))
    _discard(ctx, seat, command.card_id)


def legal(state: GameState, seat: int) -> Json:
    if seat != state.turn.active or state.turn.phase != "ACTION" or not over_limit(state, seat):
        return {}
    # rule: TRN-06. These values replace the ones of dice.py, which stands earlier in the list of rules.
    return {
        "can_end_turn": False,
        "end_turn_blockers": ["progress_hand_over_limit"],
        "discardable_progress_cards": list(state.players[seat].progress_hand),
    }


RULES = Rules(
    commands={"discard_progress_card": (("ACTION",), discard_progress_card)},
    steps={"progress.draw": draw, "progress.limit": limit, "progress.discarded": discarded},
    answers={"discard_progress_cards": check_card_ids},
    legal=legal,
)
