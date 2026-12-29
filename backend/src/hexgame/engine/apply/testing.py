"""Handlers for test games: a prepared position, and changes that somebody makes while testing."""

import json
from dataclasses import fields
from typing import Any

from hexgame.engine.apply.tools import move
from hexgame.engine.constants import track_of
from hexgame.engine.serialize import state_from_json
from hexgame.engine.state import GameState


def test_situation_loaded(state: GameState, event: Any) -> None:
    """TestSituationLoaded: the saved position replaces everything."""
    saved = state_from_json(json.dumps(event.state).encode(), state.topo)
    for entry in fields(saved):
        setattr(state, entry.name, getattr(saved, entry.name))
    state.seq = 0  # the events of this game are counted from here


def _give_cards(state: GameState, data: Any) -> None:
    move(state, data["cards"], None, data["seat"])


def _take_cards(state: GameState, data: Any) -> None:
    move(state, data["cards"], data["seat"], None)


def _next_progress_card(state: GameState, data: Any) -> None:
    for deck in state.decks.values():
        for card in deck:
            if state.cards[card] == data["card_type"]:
                deck.remove(card)
                state.decks[track_of(card)].insert(0, card)
                return


def _raiders(state: GameState, data: Any) -> None:
    state.barbarian_position = data["position"]


def _knights(state: GameState, data: Any) -> None:
    mine = [knight for _, knight in sorted(state.board.knights.items()) if knight.owner == data["seat"]]
    for knight in mine:
        knight.active = data["active"]
    if state.turn.active == data["seat"] and state.turn.phase == "ACTION":
        state.turn.eligible_knights = [knight.id for knight in mine if knight.active]


CHANGES = {
    "give_cards": _give_cards,
    "take_cards": _take_cards,
    "next_progress_card": _next_progress_card,
    "raiders": _raiders,
    "knights": _knights,
}


def test_state_changed(state: GameState, event: Any) -> None:
    """TestStateChanged: one of the changes of the testing menu."""
    CHANGES[event.change](state, event.data)


APPLY = {
    "TestSituationLoaded": test_situation_loaded,
    "TestStateChanged": test_state_changed,
}
