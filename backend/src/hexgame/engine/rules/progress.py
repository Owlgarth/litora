"""Draw and play progress cards, and keep hands within their limit (DIC-04 to DIC-07, PC-03 to PC-08)."""

from typing import Any

from hexgame.engine.constants import VP_CARDS, track_of
from hexgame.engine.context import Answers, Context, Problem, Question, Rules, refuse, require
from hexgame.engine.events import (
    ProgressCardDiscarded,
    ProgressCardDrawn,
    ProgressCardPlayed,
    ProgressCardReturned,
    VpCardRevealed,
)
from hexgame.engine.queries import over_limit, turn_order
from hexgame.engine.rules import cards_politics, cards_science, cards_trade
from hexgame.engine.rules.card import Card, bad
from hexgame.engine.state import Decision, GameState
from hexgame.engine.words import ErrorCode, Json

CARDS: dict[str, Card] = cards_science.CARDS | cards_trade.CARDS | cards_politics.CARDS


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


def _right_phase(state: GameState, kind: str) -> bool:
    # rule: PC-03. Loaded Fortune is played before the roll, every other card in the action phase.
    return state.turn.phase == ("TURN_START" if kind == "set_dice" else "ACTION")


def play_progress_card(ctx: Context, seat: int, command: Any) -> None:
    """Play a card from the hand. It goes under its deck after everything it leads to (PC-05, PC-08)."""
    state, card_id = ctx.state, command.card_id
    if card_id not in state.players[seat].progress_hand:
        bad()
    kind = state.cards[card_id]
    if not _right_phase(state, kind):
        refuse(ErrorCode.WRONG_PHASE, "PC-03")
    card = CARDS[kind]
    useful = card.playable(state, seat)
    if not useful and not state.config.allow_futile_card_plays:
        refuse(ErrorCode.CARD_NOT_PLAYABLE, "PC-05")
    # Everybody sees the parameters, so only the ones that belong to the card are accepted.
    if useful and set(command.params) - set(card.options(state, seat)):
        bad()
    ctx.emit(ProgressCardPlayed(seat, card_id, kind, command.params if useful else {}))
    ctx.then("progress.return_card")
    if useful:
        card.play(ctx, seat, command.params)


def return_card(ctx: Context, data: Json, answers: Answers) -> None:
    card = ctx.state.card_in_play
    assert card is not None
    ctx.emit(ProgressCardReturned(card, track_of(card)))


def _playable_cards(state: GameState, seat: int) -> list[Json]:
    result = []
    for card_id in state.players[seat].progress_hand:
        kind = state.cards[card_id]
        card = CARDS[kind]
        if not _right_phase(state, kind):
            continue
        if card.playable(state, seat) or state.config.allow_futile_card_plays:
            result.append({"card_id": card_id, "card_type": kind, "param_options": card.options(state, seat)})
    return result


def legal(state: GameState, seat: int) -> Json:
    if seat != state.turn.active or state.turn.phase not in ("TURN_START", "ACTION"):
        return {}
    result: Json = {"playable_cards": _playable_cards(state, seat)}
    if state.turn.phase == "ACTION":
        result["exchange_targets"] = list(state.turn.exchange_targets)
        if over_limit(state, seat):
            # rule: TRN-06. These values replace the ones of dice.py, which stands earlier in the list of rules.
            result["can_end_turn"] = False
            result["end_turn_blockers"] = ["progress_hand_over_limit"]
            result["discardable_progress_cards"] = list(state.players[seat].progress_hand)
    return result


RULES = Rules(
    commands={
        "discard_progress_card": (("ACTION",), discard_progress_card),
        "play_progress_card": (("TURN_START", "ACTION"), play_progress_card),
    },
    steps={
        "progress.draw": draw,
        "progress.limit": limit,
        "progress.discarded": discarded,
        "progress.return_card": return_card,
    },
    answers={"discard_progress_cards": check_card_ids},
    legal=legal,
)
