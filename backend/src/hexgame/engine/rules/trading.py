"""Harbors and trades with the bank (TRD-01, TRD-02, TRD-20 to TRD-22)."""

from typing import Any

from hexgame.engine.constants import ABILITY_LEVEL, CARD_TYPES, COMMODITIES, RESOURCES
from hexgame.engine.context import Context, Rules, refuse
from hexgame.engine.events import BankTraded
from hexgame.engine.queries import has, hex_resource, own_building, total, valid_cards
from hexgame.engine.state import GameState
from hexgame.engine.words import Cards, CardType, ErrorCode, Json


def harbors_of(state: GameState, seat: int) -> set[str]:
    """The harbor types available to a seat at either end of their Paths (TRD-01)."""
    found: set[str] = set()
    for harbor in state.board.harbors:
        # rule: TRD-01. A building at either end gives access; a nearby building does not.
        if any(own_building(state, seat, vertex) for vertex in state.topo.edge_vertices[harbor.edge]):
            found.add(harbor.type)
    return found


def bank_rate(state: GameState, seat: int, card: CardType) -> int:
    """The best rate available to a seat for one card type (TRD-20)."""
    harbors = harbors_of(state, seat)
    rates = [4]
    # rule: TRD-20. Trade Winds applies only during the owner's turn.
    if seat == state.turn.active and card in state.turn.rate_boosts:
        rates.append(2)
    # rule: CIT-11. Commerce level 3 improves every commodity rate.
    if card in COMMODITIES and state.players[seat].levels["trade"] >= ABILITY_LEVEL:
        rates.append(2)
    # rule: TRD-02 and TRD-20. A resource harbor helps only its own resource.
    if card in RESOURCES and card in harbors:
        rates.append(2)
    # rule: TRD-32. The Trader improves the resource of its hex, not its commodity.
    place = state.board.merchant_hex if state.board.merchant_owner == seat else None
    if place is not None and hex_resource(state, place) == card:
        rates.append(2)
    # rule: TRD-02. A general harbor helps every card type at 3:1.
    if "generic" in harbors:
        rates.append(3)
    return min(rates)


def both_sides(give: object, receive: object) -> tuple[Cards, Cards]:
    """Validate two real, disjoint card piles (TRD-12)."""
    given, received = valid_cards(give), valid_cards(receive)
    if given is None or received is None or not given or not received or set(given) & set(received):
        refuse(ErrorCode.INVALID_PARAMS, "TRD-12")
    return given, received


def bank_trade(ctx: Context, seat: int, command: Any) -> None:
    """Trade several packages with the bank in one command (TRD-21)."""
    state = ctx.state
    give, receive = both_sides(command.give, command.receive)
    rates = {card: bank_rate(state, seat, card) for card in give}
    # rule: TRD-21. Every given type is paid in whole packages at its own best rate.
    if any(number % rates[card] for card, number in give.items()):
        refuse(ErrorCode.INVALID_PARAMS, "TRD-21")
    if sum(number // rates[card] for card, number in give.items()) != total(receive):
        refuse(ErrorCode.INVALID_PARAMS, "TRD-21")
    if not has(state.players[seat].hand, give):
        refuse(ErrorCode.INSUFFICIENT_RESOURCES, "TRD-21")
    if not has(state.bank, receive):
        refuse(ErrorCode.LIMIT_REACHED, "TRD-21")
    ctx.emit(BankTraded(seat, give, receive))


def legal(state: GameState, seat: int) -> Json:
    if seat != state.turn.active or state.turn.phase != "ACTION":
        return {}
    return {"bank_rates": {card: bank_rate(state, seat, card) for card in CARD_TYPES}}


RULES = Rules(
    commands={"bank_trade": (("ACTION",), bank_trade)},
    legal=legal,
)
