"""Produce the cards of the number rolled, subject to the bank (PRD-01 to PRD-08)."""

from typing import cast

from hexgame.engine.constants import ABILITY_LEVEL, CARD_TYPES, CITY_GETS, RESOURCES, SETTLEMENT_GETS
from hexgame.engine.context import Answers, Context, Problem, Question, Rules
from hexgame.engine.events import FreeResourceChosen, ResourcesProduced, ShortageApplied
from hexgame.engine.queries import bank_resources, turn_order
from hexgame.engine.state import Decision, GameState
from hexgame.engine.words import Cards, ErrorCode, Json


def wanted_cards(state: GameState, number: int) -> dict[int, Cards]:
    """Work out every seat's cards before applying the bank's limits (PRD-06)."""
    wanted: dict[int, Cards] = {}
    for hex, tile_number in enumerate(state.board.hex_number):
        # rule: PRD-01. Only matching land Tiles outside the Bandit produce.
        if tile_number != number or hex == state.board.robber_hex or not state.topo.hex_is_land[hex]:
            continue
        terrain = state.board.hex_terrain[hex]
        # rule: PRD-04. Every building around a Tile collects from it.
        for vertex in state.topo.hex_vertices[hex]:
            building = state.board.buildings.get(vertex)
            if building is None:
                continue
            # rule: PRD-03 and PRD-05. A laid-down City has kind "settlement".
            yields = CITY_GETS.get(terrain, {}) if building.kind == "city" else SETTLEMENT_GETS.get(terrain, {})
            if not yields:
                continue
            cards = wanted.setdefault(building.owner, {})
            for card, count in yields.items():
                cards[card] = cards.get(card, 0) + count
    return wanted


def limit_by_bank(wanted: dict[int, Cards], bank: Cards) -> tuple[dict[int, Cards], list[ShortageApplied]]:
    """Pay each card type independently when the bank cannot pay everybody (PRD-07)."""
    paid: dict[int, Cards] = {}
    shortages: list[ShortageApplied] = []
    for card in CARD_TYPES:
        wanting = {seat: cards[card] for seat, cards in wanted.items() if cards.get(card, 0)}
        total = sum(wanting.values())
        left = bank.get(card, 0)
        if total <= left:
            for seat, count in wanting.items():
                paid.setdefault(seat, {})[card] = count
            continue
        shortages.append(ShortageApplied(card, wanting, left))
        # rule: PRD-07. With one seat, that seat gets what is left; with several, nobody does.
        if len(wanting) == 1 and left:
            seat = next(iter(wanting))
            paid.setdefault(seat, {})[card] = left
    return paid, shortages


def production_produce(ctx: Context, data: Json, _answers: Answers) -> None:
    """Emit all shortages before the single public production result (PRD-10)."""
    number = cast(int, data["number"])
    wanted = wanted_cards(ctx.state, number)
    ordered = {seat: wanted[seat] for seat in turn_order(ctx.state) if seat in wanted}
    paid, shortages = limit_by_bank(ordered, ctx.state.bank)
    for shortage in shortages:
        ctx.emit(shortage)
    ctx.emit(ResourcesProduced(number, paid))
    # rule: PRD-08. Only seats that received no production cards enter the free-resource queue.
    ctx.then("production.free", got=[seat for seat in turn_order(ctx.state) if paid.get(seat)])


def production_free(ctx: Context, data: Json, _answers: Answers) -> None:
    """Queue the eligible players who received no production cards (PRD-08)."""
    got = set(cast(list[int], data["got"]))
    queue = [
        seat
        for seat in turn_order(ctx.state)
        if seat not in got and ctx.state.players[seat].levels["science"] >= ABILITY_LEVEL
    ]
    ctx.then("production.ask_free", queue=queue)


def production_ask_free(ctx: Context, data: Json, _answers: Answers) -> None:
    """Ask for free resources, together when the bank can pay the whole queue (PRD-08)."""
    queue = cast(list[int], data["queue"])
    if not queue or bank_resources(ctx.state) == 0:
        return
    # rule: PRD-08. A short bank makes the players choose one after another.
    enough = all(ctx.state.bank.get(resource, 0) >= len(queue) for resource in RESOURCES)
    asked = queue if enough else queue[:1]
    ctx.ask(
        [Question("choose_free_resource", seat, {}) for seat in asked],
        "production.free_chosen",
        queue=queue,
    )


def production_free_chosen(ctx: Context, data: Json, answers: Answers) -> None:
    """Apply a completed batch in turn order, then continue with the remaining queue (PRD-08, TRN-10)."""
    queue = cast(list[int], data["queue"])
    for seat in turn_order(ctx.state):
        if seat in answers:
            # rule: PRD-08. A null resource declines the choice.
            ctx.emit(FreeResourceChosen(seat, answers[seat]["resource"]))
    remaining = [seat for seat in queue if seat not in answers]
    if remaining:
        ctx.then("production.ask_free", queue=remaining)


def free_resource_answer(state: GameState, _decision: Decision, answer: Json) -> Problem | None:
    """Check a free-resource answer, including the required key and the bank (PRD-08)."""
    if "resource" not in answer:
        # rule: PRD-08. A missing key is not the same as a null resource.
        return Problem(ErrorCode.INVALID_PARAMS, "PRD-08")
    resource = answer["resource"]
    if resource is None:
        return None
    if resource not in RESOURCES:
        return Problem(ErrorCode.INVALID_PARAMS, "PRD-08")
    if state.bank.get(resource, 0) < 1:
        # rule: PRD-08. Commodities and resources missing from the bank cannot be chosen.
        return Problem(ErrorCode.INSUFFICIENT_RESOURCES, "PRD-08")
    return None


RULES = Rules(
    steps={
        "production.produce": production_produce,
        "production.free": production_free,
        "production.ask_free": production_ask_free,
        "production.free_chosen": production_free_chosen,
    },
    answers={"choose_free_resource": free_resource_answer},
)
