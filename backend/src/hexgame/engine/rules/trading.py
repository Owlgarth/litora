"""Harbors, bank trades and offers between players (TRD-01 to TRD-14)."""

from typing import Any

from hexgame.engine.constants import ABILITY_LEVEL, CARD_TYPES, COMMODITIES, RESOURCES
from hexgame.engine.context import Context, Problem, Rules, refuse, require
from hexgame.engine.events import BankTraded, TradeCancelled, TradeExecuted, TradeOffered, TradeResponded
from hexgame.engine.queries import has, hex_resource, opponents, own_building, total, valid_cards
from hexgame.engine.state import GameState, TradeOffer
from hexgame.engine.words import Cards, CardType, ErrorCode, Json


def _problem(rule: str, code: ErrorCode = ErrorCode.INVALID_PARAMS) -> Problem:
    return Problem(code, rule)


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


def _find_offer(state: GameState, offer_id: object) -> TradeOffer | None:
    if not isinstance(offer_id, str):
        return None
    return state.trade_offers.get(offer_id)


def _required_offer(state: GameState, offer_id: object) -> TradeOffer:
    offer = _find_offer(state, offer_id)
    if offer is None:
        refuse(ErrorCode.INVALID_PARAMS, "TRD-13")
    return offer


def _recipients(state: GameState, seat: int, value: object) -> list[int]:
    """Validate the recipients of an offer and apply the active-player rule (TRD-10)."""
    recipients: list[int]
    if value == "all":
        recipients = [state.turn.active] if seat != state.turn.active else opponents(state, seat)
    elif isinstance(value, list):
        recipients = value
    else:
        refuse(ErrorCode.INVALID_PARAMS, "TRD-10")
    if not recipients or any(type(other) is not int or not 0 <= other < len(state.players) for other in recipients):
        refuse(ErrorCode.INVALID_PARAMS, "TRD-10")
    if len(set(recipients)) != len(recipients):
        refuse(ErrorCode.INVALID_PARAMS, "TRD-10")
    if seat == state.turn.active:
        # rule: TRD-10. The active player offers to opponents, never to itself.
        if state.turn.active in recipients:
            refuse(ErrorCode.INVALID_PARAMS, "TRD-10")
    elif recipients != [state.turn.active]:
        # rule: TRD-10. Every other offer has the active player as its only recipient.
        refuse(ErrorCode.INVALID_PARAMS, "TRD-10")
    return list(recipients)


def _offer_limit(state: GameState, seat: int) -> int:
    if seat == state.turn.active:
        return state.config.max_open_offers_active
    return state.config.max_open_offers_others


def _max_open_offers_reached(state: GameState, seat: int) -> bool:
    count = sum(offer.seat == seat for offer in state.trade_offers.values())
    return count >= _offer_limit(state, seat)


def _proposal_problem(state: GameState, seat: int, command: Any, give: Cards) -> Problem | None:
    replies_to = command.replies_to
    if replies_to is not None:
        # rule: TRD-13. A counter is a new offer by a recipient, not by the active player.
        if seat == state.turn.active or not isinstance(replies_to, str):
            return _problem("TRD-13")
        original = _find_offer(state, replies_to)
        if original is None or seat not in original.to:
            return _problem("TRD-13")
    # rule: TRD-13. Offers do not reserve cards, but each seat has a limit on open offers.
    if _max_open_offers_reached(state, seat):
        return Problem(ErrorCode.LIMIT_REACHED, "TRD-13")
    if not has(state.players[seat].hand, give):
        return Problem(ErrorCode.INSUFFICIENT_RESOURCES, "TRD-13")
    return None


def propose_trade(ctx: Context, seat: int, command: Any) -> None:
    """Make an offer, or decline an original offer and make a counter (TRD-13)."""
    give, receive = both_sides(command.give, command.receive)
    recipients = _recipients(ctx.state, seat, command.to)
    require(_proposal_problem(ctx.state, seat, command, give))
    offer_id = f"t:{ctx.state.counters.get('offer', 0) + 1}"
    replies_to = command.replies_to
    original = _required_offer(ctx.state, replies_to) if replies_to is not None else None
    if original is not None and seat not in original.declined:
        # rule: TRD-13. A counter declines the original in the same command.
        ctx.emit(TradeResponded(original.id, seat, "decline"))
    ctx.emit(TradeOffered(offer_id, seat, give, receive, recipients, replies_to))


def _response_problem(state: GameState, seat: int, offer: TradeOffer, response: Any) -> Problem | None:
    if seat not in offer.to or response not in ("accept", "decline"):
        return _problem("TRD-13")
    if response == "accept":
        # rule: TRD-13. The answering seat gives what the offer names in receive.
        if not has(state.players[seat].hand, offer.receive):
            return Problem(ErrorCode.INSUFFICIENT_RESOURCES, "TRD-13")
        # rule: TRD-13. An immediate trade needs both hands, not only the answering hand.
        if seat == state.turn.active and offer.seat != seat and not has(state.players[offer.seat].hand, offer.give):
            return Problem(ErrorCode.TRADE_NO_LONGER_VALID, "TRD-13")
    return None


def respond_trade(ctx: Context, seat: int, command: Any) -> None:
    """Accept or decline an offer addressed to this seat (TRD-13)."""
    offer = _required_offer(ctx.state, command.offer_id)
    require(_response_problem(ctx.state, seat, offer, command.response))
    immediate = command.response == "accept" and seat == ctx.state.turn.active and offer.seat != seat
    ctx.emit(TradeResponded(offer.id, seat, command.response))
    if immediate:
        # rule: TRD-13. The active player accepts another player's offer and the trade happens at once.
        ctx.emit(TradeExecuted(offer.id, offer.seat, seat, offer.give, offer.receive))


def _confirm_problem(state: GameState, seat: int, offer: TradeOffer, with_seat: Any) -> Problem | None:
    if offer.seat != seat:
        return _problem("TRD-13")
    if type(with_seat) is not int or with_seat not in offer.accepted or not 0 <= with_seat < len(state.players):
        return _problem("TRD-13")
    # rule: TRD-13. Acceptance does not reserve cards, so check both hands immediately before execution.
    if not has(state.players[seat].hand, offer.give) or not has(state.players[with_seat].hand, offer.receive):
        return Problem(ErrorCode.TRADE_NO_LONGER_VALID, "TRD-13")
    return None


def confirm_trade(ctx: Context, seat: int, command: Any) -> None:
    """Execute the active player's offer with one accepting seat (TRD-13)."""
    offer = _required_offer(ctx.state, command.offer_id)
    require(_confirm_problem(ctx.state, seat, offer, command.with_seat))
    ctx.emit(TradeExecuted(offer.id, offer.seat, command.with_seat, offer.give, offer.receive))


def _cancel_problem(seat: int, offer: TradeOffer) -> Problem | None:
    if offer.seat != seat:
        return _problem("TRD-13")
    return None


def cancel_trade(ctx: Context, seat: int, command: Any) -> None:
    """Cancel an offer made by this seat (TRD-13)."""
    offer = _required_offer(ctx.state, command.offer_id)
    require(_cancel_problem(seat, offer))
    ctx.emit(TradeCancelled(offer.id, "cancelled"))


def after_change(ctx: Context) -> None:
    """Close offers whose maker can no longer pay them (TRD-13)."""
    # rule: TRD-13. Emitting TradeCancelled removes from the dictionary, so iterate over a snapshot.
    for offer in list(ctx.state.trade_offers.values()):
        if not has(ctx.state.players[offer.seat].hand, offer.give):
            ctx.emit(TradeCancelled(offer.id, "cannot_pay"))


def legal(state: GameState, seat: int) -> Json:
    if state.turn.phase != "ACTION":
        return {}
    result: Json = {}
    if seat == state.turn.active:
        result["bank_rates"] = {card: bank_rate(state, seat, card) for card in CARD_TYPES}
    reached = _max_open_offers_reached(state, seat)
    # rule: TRD-13. Every seat sees whether it can make an offer during ACTION.
    result["trade"] = {
        "can_propose": bool(state.players[seat].hand) and not reached,
        "max_open_offers_reached": reached,
    }
    return result


RULES = Rules(
    commands={
        "bank_trade": (("ACTION",), bank_trade),
        "propose_trade": (("ACTION",), propose_trade),
        "respond_trade": (("ACTION",), respond_trade),
        "confirm_trade": (("ACTION",), confirm_trade),
        "cancel_trade": (("ACTION",), cancel_trade),
    },
    for_everyone=("propose_trade", "respond_trade", "cancel_trade"),
    after_change=(after_change,),
    legal=legal,
)
