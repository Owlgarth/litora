"""The cards of the trade deck."""

from typing import Any

from hexgame.engine.constants import CARD_TYPES, COMMODITIES, RESOURCES
from hexgame.engine.context import Answers, Context, Problem, Question, Rules, refuse
from hexgame.engine.events import (
    CardsTransferred,
    CommodityExchanged,
    CommodityExchangeStarted,
    MerchantPlaced,
    TradeRateBoosted,
)
from hexgame.engine.queries import hand_size, has, hex_resource, opponents, owners_at_hex, total, valid_cards
from hexgame.engine.rules.card import Card, bad, leaders, one_of, target_of, with_cards
from hexgame.engine.state import Decision, GameState
from hexgame.engine.words import CardType, ErrorCode, Json

# trade_rate_boost


def trade_rate_boost(ctx: Context, seat: int, params: Json) -> None:
    """Give one card type to the bank at 2:1 until the end of the turn (TRD-20)."""
    card = params.get("card_type")
    if card not in CARD_TYPES:
        bad("trade_rate_boost")
    ctx.emit(TradeRateBoosted(seat, card))


# commodity_exchange


def _can_exchange(state: GameState, seat: int) -> bool:
    hand = state.players[seat].hand
    return any(hand.get(card, 0) for card in RESOURCES) and bool(with_cards(state, seat))


def commodity_exchange(ctx: Context, seat: int, params: Json) -> None:
    ctx.emit(CommodityExchangeStarted(seat, opponents(ctx.state, seat)))


def commodity_exchange_offer(ctx: Context, seat: int, command: Any) -> None:
    """Offer 1 resource for a commodity, once to each opponent until the end of the turn."""
    state, target, resource = ctx.state, command.target, command.resource
    if type(target) is not int or resource not in RESOURCES:
        refuse(ErrorCode.INVALID_PARAMS, "commodity_exchange")
    if target not in state.turn.exchange_targets:
        refuse(ErrorCode.LIMIT_REACHED, "commodity_exchange")
    if not state.players[seat].hand.get(resource, 0):
        refuse(ErrorCode.INSUFFICIENT_RESOURCES, "commodity_exchange")
    owned = [card for card in COMMODITIES if state.players[target].hand.get(card, 0)]
    if not owned:
        # No card moves, but the offer to this opponent is used up.
        ctx.emit(CommodityExchanged(seat, target, resource, None))
        return
    auto = {"commodity": owned[0]} if len(owned) == 1 else None
    question = Question("give_commodity", target, {"offered_resource": resource}, auto=auto)
    ctx.ask([question], "trade.commodity_given", seat=seat, resource=resource)


def commodity_given(ctx: Context, data: Json, answers: Answers) -> None:
    for target, answer in answers.items():
        ctx.emit(CommodityExchanged(data["seat"], target, data["resource"], answer["commodity"]))


def check_commodity(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """A commodity from the opponent's own hand."""
    card = answer.get("commodity")
    if card in COMMODITIES and state.players[decision.seat].hand.get(card, 0):
        return None
    return Problem(ErrorCode.INVALID_PARAMS, "commodity_exchange")


# take_from_leader


def take_from_leader(ctx: Context, seat: int, params: Json) -> None:
    """Look at the hand of an opponent with more points and take 2 cards, or all if there are fewer."""
    target = target_of(params, leaders(ctx.state, seat), "take_from_leader")
    count = min(2, hand_size(ctx.state, target))
    # The hand is copied, because the question is saved.
    payload = {"target": target, "revealed_hand": dict(ctx.state.players[target].hand), "count": count}
    ctx.ask([Question("pick_cards_from_hand", seat, payload, count)], "trade.cards_picked", target=target)


def cards_picked(ctx: Context, data: Json, answers: Answers) -> None:
    for seat, answer in answers.items():
        ctx.emit(CardsTransferred(data["target"], seat, answer["cards"], "take_from_leader"))


def check_picked_cards(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """Exactly `count` cards from the hand that was shown."""
    cards = valid_cards(answer.get("cards"))
    if cards is None or total(cards) != decision.payload["count"] or not has(decision.payload["revealed_hand"], cards):
        return Problem(ErrorCode.INVALID_PARAMS, "take_from_leader")
    return None


# place_merchant


def _merchant_places(state: GameState, seat: int) -> list[str]:
    """Known Tiles with a resource, next to a building of the seat (TRD-31)."""
    return [
        name
        for hex, name in enumerate(state.topo.hex_ids)
        if state.board.hex_discovered[hex] and hex_resource(state, hex) and seat in owners_at_hex(state, hex)
    ]


def place_merchant(ctx: Context, seat: int, params: Json) -> None:
    hex = params.get("hex")
    if hex not in _merchant_places(ctx.state, seat):
        refuse(ErrorCode.ILLEGAL_PLACEMENT, "TRD-31")
    # rule: TRD-33. Whoever had the Trader before loses it, together with its point.
    ctx.emit(MerchantPlaced(seat, hex, ctx.state.board.merchant_owner))


# take_resource_type and take_commodity_type


def _take_type(name: str, param: str, types: tuple[CardType, ...], most: int) -> Card:
    """Every opponent gives up to `most` cards of one type. The type may be one that nobody has (PC-05)."""

    def play(ctx: Context, seat: int, params: Json) -> None:
        card = params.get(param)
        if card not in types:
            bad(name)
        for other in opponents(ctx.state, seat):
            count = min(most, ctx.state.players[other].hand.get(card, 0))
            if count:
                ctx.emit(CardsTransferred(other, seat, {card: count}, name))

    return Card(lambda state, seat: bool(with_cards(state, seat)), play, lambda state, seat: {param: list(types)})


CARDS: dict[str, Card] = {
    "commodity_exchange": Card(_can_exchange, commodity_exchange),
    "take_from_leader": one_of("target", leaders, take_from_leader),
    "place_merchant": one_of("hex", _merchant_places, place_merchant),
    "trade_rate_boost": one_of("card_type", lambda state, seat: list(CARD_TYPES), trade_rate_boost),
    "take_resource_type": _take_type("take_resource_type", "resource", RESOURCES, 2),
    "take_commodity_type": _take_type("take_commodity_type", "commodity", COMMODITIES, 1),
}

RULES = Rules(
    commands={"commodity_exchange_offer": (("ACTION",), commodity_exchange_offer)},
    steps={"trade.commodity_given": commodity_given, "trade.cards_picked": cards_picked},
    answers={"give_commodity": check_commodity, "pick_cards_from_hand": check_picked_cards},
)
