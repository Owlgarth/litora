"""The cards of the politics deck."""

from hexgame.engine.apply.tools import knight_kind
from hexgame.engine.context import Answers, Context, Problem, Question, Rules
from hexgame.engine.events import (
    CardsTransferred,
    KnightPlaced,
    KnightRemoved,
    KnightsActivatedAll,
    ProgressCardStolen,
    RobberMoved,
    RouteRemoved,
)
from hexgame.engine.queries import (
    allowed,
    hand_size,
    has,
    knights_of,
    opponents,
    own_building,
    owners_at_hex,
    routes_at,
    total,
    turn_order,
    valid_cards,
)
from hexgame.engine.rules.card import Card, bad, leaders, one_of, target_of
from hexgame.engine.rules.knights import next_id, own_knight, push_away, recruit_place_problem
from hexgame.engine.rules.places import supply_problem
from hexgame.engine.rules.robber import ask_discards, robber_hexes, steal
from hexgame.engine.scoring import compute_vp
from hexgame.engine.state import Decision, GameState
from hexgame.engine.words import ErrorCode, Json

# remove_route


def is_open(state: GameState, edge: int) -> bool:
    """Whether the owner of a road or ship has nothing else at one of its ends."""
    # Only the owner's pieces matter, not the ones of other players or of the player who uses the card.
    owner = state.board.routes[edge].owner
    return any(
        not own_building(state, owner, vertex)
        and own_knight(state, owner, vertex) is None
        and all(other == edge for other, _ in routes_at(state, owner, vertex))
        for vertex in state.topo.edge_vertices[edge]
    )


def _open_routes(state: GameState, seat: int) -> list[str]:
    return [state.topo.edge_ids[edge] for edge in sorted(state.board.routes) if is_open(state, edge)]


def remove_route(ctx: Context, seat: int, params: Json) -> None:
    name = params.get("edge")
    if name not in _open_routes(ctx.state, seat):
        bad("remove_route")
    piece = ctx.state.board.routes[ctx.state.topo.edge_index[name]]
    owner, kind = piece.owner, piece.kind
    if owner == seat:
        # rule: SEA-28. An own piece can be placed again, but only as the same kind.
        ctx.then("progress.ask_free_route", seat=seat, kinds=[kind], remaining=1)
    ctx.emit(RouteRemoved(owner, name, kind, seat))


# steal_progress_card


def _with_progress_cards(state: GameState, seat: int) -> list[int]:
    return [other for other in opponents(state, seat) if state.players[other].progress_hand]


def steal_progress_card(ctx: Context, seat: int, params: Json) -> None:
    """Look at the progress cards of an opponent and take one, or none."""
    target = target_of(params, _with_progress_cards(ctx.state, seat), "steal_progress_card")
    hand = ctx.state.players[target].progress_hand
    cards = [{"card_id": card, "card_type": ctx.state.cards[card]} for card in hand]
    question = Question("pick_progress_card", seat, {"target": target, "revealed_cards": cards})
    ctx.ask([question], "politics.card_picked", target=target)


def card_picked(ctx: Context, data: Json, answers: Answers) -> None:
    for seat, answer in answers.items():
        card = answer["card_id"]
        ctx.emit(ProgressCardStolen(data["target"], seat, card, ctx.state.cards[card] if card else None))


def check_picked_card(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """One of the cards that were shown, or null for none. A missing key is not the same as null."""
    shown = [entry["card_id"] for entry in decision.payload["revealed_cards"]]
    if "card_id" in answer and answer["card_id"] in (None, *shown):
        return None
    return Problem(ErrorCode.INVALID_PARAMS, "steal_progress_card")


# activate_all_knights


def _inactive(state: GameState, seat: int) -> list[str]:
    return [knight.id for _, knight in knights_of(state, seat) if not knight.active]


def activate_all_knights(ctx: Context, seat: int, params: Json) -> None:
    # rule: KN-20. They do not join `eligible_knights`, so they cannot act in this turn.
    ctx.emit(KnightsActivatedAll(seat, _inactive(ctx.state, seat)))


# force_displace


def _displaceable(state: GameState, seat: int) -> list[str]:
    """Crossings with an opponent's knight of any level, where an own road or ship ends."""
    return [
        state.topo.vertex_ids[vertex]
        for vertex, knight in sorted(state.board.knights.items(), key=lambda item: item[0])
        if knight.owner != seat and any(routes_at(state, seat, vertex))
    ]


def force_displace(ctx: Context, seat: int, params: Json) -> None:
    name = params.get("vertex")
    if name not in _displaceable(ctx.state, seat):
        bad("force_displace")
    push_away(ctx, seat, ctx.state.topo.vertex_index[name])


# robber_tax


def _tax_hexes(state: GameState, seat: int) -> list[str]:
    # rule: BAR-16. Before the first attack, there is no Bandit to move.
    return robber_hexes(state) if state.board.robber_hex is not None else []


def robber_tax(ctx: Context, seat: int, params: Json) -> None:
    """Move the Bandit and take 1 random card from every opponent at its new Tile. The Corsair stays (SEA-29)."""
    state, name = ctx.state, params.get("hex")
    if name not in _tax_hexes(state, seat):
        bad("robber_tax")
    assert state.board.robber_hex is not None
    ctx.emit(RobberMoved(seat, state.topo.hex_ids[state.board.robber_hex], name, "robber_tax"))
    near = owners_at_hex(state, state.topo.hex_index[name])
    for other in opponents(state, seat):
        if other in near:
            steal(ctx, other, seat)


# defect_knight


def _with_knights(state: GameState, seat: int) -> list[int]:
    return [other for other in opponents(state, seat) if knights_of(state, other)]


def defect_knight(ctx: Context, seat: int, params: Json) -> None:
    """An opponent chooses one of their knights to lose. Then the player may place one."""
    target = target_of(params, _with_knights(ctx.state, seat), "defect_knight")
    options = [ctx.state.topo.vertex_ids[vertex] for vertex, _ in knights_of(ctx.state, target)]
    auto = {"vertex": options[0]} if len(options) == 1 else None
    question = Question("choose_knight_to_remove", target, {"options": options}, auto=auto)
    ctx.ask([question], "politics.knight_chosen", seat=seat)


def knight_chosen(ctx: Context, data: Json, answers: Answers) -> None:
    state, seat = ctx.state, data["seat"]
    for target, answer in answers.items():
        knight = state.board.knights[state.topo.vertex_index[answer["vertex"]]]
        level, active = knight.level, knight.active
        ctx.emit(KnightRemoved(target, knight.id, answer["vertex"], level, "defect_knight"))
        levels = [n for n in range(1, level + 1) if supply_problem(state, seat, knight_kind(n)) is None]
        places = allowed(state.topo.vertex_ids, lambda vertex: recruit_place_problem(state, seat, vertex))
        if levels and places:
            payload = {"levels": levels, "active": active, "options": places}
            ctx.ask([Question("place_defected_knight", seat, payload)], "politics.knight_placed", active=active)


def knight_placed(ctx: Context, data: Json, answers: Answers) -> None:
    for seat, answer in answers.items():
        if answer.get("skip") is not True:
            name, level = answer["vertex"], answer["level"]
            # rule: KN-20. It gets a new ID that is not in `eligible_knights`, so it cannot act in this turn.
            new = next_id(ctx.state, seat)
            ctx.emit(KnightPlaced(seat, new, name, level, data["active"], "defect_knight"))


def check_knight_to_remove(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    if answer.get("vertex") in decision.payload["options"]:
        return None
    return Problem(ErrorCode.INVALID_PARAMS, "defect_knight")


def check_new_knight(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """Either skip, or a Crossing and a level from the question."""
    if answer.get("skip") is True:
        return None
    level = answer.get("level")
    if (
        answer.get("vertex") in decision.payload["options"]
        and type(level) is int
        and level in decision.payload["levels"]
    ):
        return None
    return Problem(ErrorCode.INVALID_PARAMS, "defect_knight")


# leader_gifts


def leader_gifts(ctx: Context, seat: int, params: Json) -> None:
    """Every opponent with more points gives 2 cards, or all if they have fewer, at the same time (TRN-10)."""
    questions = []
    for other in leaders(ctx.state, seat):
        count = min(2, hand_size(ctx.state, other))
        questions.append(Question("give_cards", other, {"count": count, "to": seat}, count))
    ctx.ask(questions, "politics.cards_given", seat=seat)


def cards_given(ctx: Context, data: Json, answers: Answers) -> None:
    for other in turn_order(ctx.state):
        if other in answers:
            ctx.emit(CardsTransferred(other, data["seat"], answers[other]["cards"], "leader_gifts"))


def check_gift(state: GameState, decision: Decision, answer: Json) -> Problem | None:
    """Exactly `count` cards from the giver's own hand."""
    cards = valid_cards(answer.get("cards"))
    if cards is None or total(cards) != decision.payload["count"] or not has(state.players[decision.seat].hand, cards):
        return Problem(ErrorCode.INVALID_PARAMS, "leader_gifts")
    return None


# leaders_discard


def _discarding(state: GameState, seat: int) -> list[int]:
    """Opponents with at least as many points and at least 2 cards, so that half of them is at least 1."""
    points = compute_vp(state, seat)
    return [
        other for other in opponents(state, seat) if compute_vp(state, other) >= points and hand_size(state, other) >= 2
    ]


def leaders_discard(ctx: Context, seat: int, params: Json) -> None:
    ask_discards(ctx, _discarding(ctx.state, seat), "leaders_discard")


CARDS: dict[str, Card] = {
    "remove_route": one_of("edge", _open_routes, remove_route),
    "steal_progress_card": one_of("target", _with_progress_cards, steal_progress_card),
    "activate_all_knights": Card(lambda state, seat: bool(_inactive(state, seat)), activate_all_knights),
    "force_displace": one_of("vertex", _displaceable, force_displace),
    "robber_tax": one_of("hex", _tax_hexes, robber_tax),
    "defect_knight": one_of("target", _with_knights, defect_knight),
    "leader_gifts": Card(lambda state, seat: bool(leaders(state, seat)), leader_gifts),
    "leaders_discard": Card(lambda state, seat: bool(_discarding(state, seat)), leaders_discard),
}

RULES = Rules(
    steps={
        "politics.card_picked": card_picked,
        "politics.knight_chosen": knight_chosen,
        "politics.knight_placed": knight_placed,
        "politics.cards_given": cards_given,
    },
    answers={
        "pick_progress_card": check_picked_card,
        "choose_knight_to_remove": check_knight_to_remove,
        "place_defected_knight": check_new_knight,
        "give_cards": check_gift,
    },
)
