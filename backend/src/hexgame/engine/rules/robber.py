"""Resolve a 7, move the Bandit or Corsair, and steal cards (ROB-*, SEA-16)."""

from typing import Any

from hexgame.engine.constants import CARD_TYPES, HAND_LIMIT, HAND_LIMIT_PER_WALL
from hexgame.engine.context import Answers, Context, Problem, Question, Rules
from hexgame.engine.events import CardsDiscarded, CardStolen, PirateMoved, RobberMoved
from hexgame.engine.queries import (
    hand_size,
    has,
    opponents,
    owners_at_hex,
    ship_owners_at_hex,
    total,
    turn_order,
    valid_cards,
)
from hexgame.engine.state import Decision, GameState
from hexgame.engine.words import ErrorCode, Json


def hand_limit(state: GameState, seat: int) -> int:
    # rule: ROB-02 and WAL-03. Only the seat's own Ramparts raise its limit.
    walls = sum(1 for building in state.board.buildings.values() if building.owner == seat and building.wall)
    return HAND_LIMIT + HAND_LIMIT_PER_WALL * walls


def robber_hexes(state: GameState) -> list[str]:
    """Discovered land Tiles other than the Bandit's current Tile (ROB-04, SEA-38)."""
    topo, board = state.topo, state.board
    land = (hex for hex in range(len(topo.hex_ids)) if topo.hex_is_land[hex] and board.hex_discovered[hex])
    return [topo.hex_ids[hex] for hex in land if hex != board.robber_hex]


def pirate_hexes(state: GameState) -> list[str]:
    """Sea Tiles other than the Corsair's current Tile (SEA-16, SEA-23)."""
    topo = state.topo
    return [
        name for hex, name in enumerate(topo.hex_ids) if not topo.hex_is_land[hex] and hex != state.board.pirate_hex
    ]


def seven(ctx: Context, data: Json, answers: Answers) -> None:
    """Ask every player over the hand limit to discard at the same time (ROB-02, TRN-10)."""
    state = ctx.state
    over = [seat for seat in turn_order(state) if hand_size(state, seat) > hand_limit(state, seat)]
    # The discard batch runs before this step because the last step queued runs first.
    ctx.then("robber.choose")
    ask_discards(ctx, over, "seven")


def ask_discards(ctx: Context, seats: list[int], reason: str) -> None:
    """Ask the given seats for half their hand, rounded down, in one batch."""
    questions = []
    for seat in seats:
        count = hand_size(ctx.state, seat) // 2
        questions.append(Question("discard_cards", seat, {"count": count, "reason": reason}, count))
    ctx.ask(questions, "robber.discarded", reason=reason)


def discarded(ctx: Context, data: Json, answers: Answers) -> None:
    """Apply a completed discard batch in turn order (TRN-10)."""
    for seat in turn_order(ctx.state):
        if seat in answers:
            ctx.emit(CardsDiscarded(seat, answers[seat]["cards"], data["reason"]))


def check_cards(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """Exactly `count` cards from the answering player's own hand (ROB-02)."""
    cards = valid_cards(answer.get("cards"))
    if cards is None or total(cards) != decision.payload["count"] or not has(state.players[decision.seat].hand, cards):
        return Problem(ErrorCode.INVALID_PARAMS, "ROB-02")
    return None


def choose(ctx: Context, data: Json, answers: Answers) -> None:
    """Choose the Bandit or Corsair only after the first attack (ROB-03)."""
    # rule: ROB-03. Before the first attack there is no move or steal.
    if ctx.state.attacks_count:
        ctx.ask([Question("choose_robber_or_pirate", ctx.state.turn.active, {})], "robber.chosen")


def chosen(ctx: Context, data: Json, answers: Answers) -> None:
    """Ask for a destination of the chosen piece."""
    for seat, answer in answers.items():
        if answer["target"] == "robber":
            question = Question("move_robber", seat, {"allowed_hexes": robber_hexes(ctx.state)})
        else:
            question = Question("move_pirate", seat, {"allowed_hexes": pirate_hexes(ctx.state)})
        ctx.ask([question], "robber.move", target=answer["target"])


def move(ctx: Context, data: Json, answers: Answers) -> None:
    """Move the chosen piece after its destination has been answered."""
    for seat, answer in answers.items():
        move_piece(ctx, seat, data["target"], answer["hex"], "seven")


def move_piece(ctx: Context, seat: int, target: str, hex: str, reason: Any) -> None:
    """Move the Bandit or Corsair, then ask for a victim if anybody can be robbed."""
    state, topo = ctx.state, ctx.state.topo
    index = topo.hex_index[hex]
    old = state.board.robber_hex if target == "robber" else state.board.pirate_hex
    assert old is not None
    if target == "robber":
        ctx.emit(RobberMoved(seat, topo.hex_ids[old], hex, reason))
        near = owners_at_hex(state, index)
    else:
        ctx.emit(PirateMoved(seat, topo.hex_ids[old], hex, reason))
        near = ship_owners_at_hex(state, index)
    # rule: ROB-05 and SEA-16. The mover, Wardens and cardless opponents do not qualify.
    candidates = [other for other in opponents(state, seat) if other in near and hand_size(state, other) > 0]
    if candidates:
        auto = {"seat": candidates[0]} if len(candidates) == 1 else None
        ctx.ask([Question("choose_steal_victim", seat, {"candidates": candidates}, auto=auto)], "robber.steal")


def steal_step(ctx: Context, data: Json, answers: Answers) -> None:
    """Steal from the victim chosen in the completed batch."""
    for seat, answer in answers.items():
        steal(ctx, answer["seat"], seat)


def steal(ctx: Context, from_seat: int, to_seat: int) -> None:
    """Take one random card, with every physical card equally likely (ROB-05)."""
    hand = ctx.state.players[from_seat].hand
    cards = [card for card in CARD_TYPES for _ in range(hand.get(card, 0))]
    if not cards:
        return
    number = ctx.state.counters.get("steal", 0) + 1
    picked = ctx.rng.draw("steal", number, len(cards))
    ctx.emit(CardStolen(from_seat, to_seat, cards[picked], number))


def check_target(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """The target is one of the two pieces (SEA-16)."""
    return None if answer.get("target") in ("robber", "pirate") else Problem(ErrorCode.INVALID_PARAMS, "SEA-16")


def check_hex(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """The destination is in the list sent with the question (ROB-04, SEA-16)."""
    if answer.get("hex") in decision.payload["allowed_hexes"]:
        return None
    return Problem(ErrorCode.INVALID_PARAMS, "ROB-04" if decision.kind == "move_robber" else "SEA-16")


def check_victim(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """The victim is in the candidate list sent with the question (ROB-05)."""
    seat = answer.get("seat")
    if type(seat) is not int or seat not in decision.payload["candidates"]:
        return Problem(ErrorCode.INVALID_PARAMS, "ROB-05")
    return None


RULES = Rules(
    steps={
        "robber.seven": seven,
        "robber.discarded": discarded,
        "robber.choose": choose,
        "robber.chosen": chosen,
        "robber.move": move,
        "robber.steal": steal_step,
    },
    answers={
        "discard_cards": check_cards,
        "choose_robber_or_pirate": check_target,
        "move_robber": check_hex,
        "move_pirate": check_hex,
        "choose_steal_victim": check_victim,
    },
)
