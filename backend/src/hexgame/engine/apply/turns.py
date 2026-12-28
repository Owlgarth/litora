"""Handlers for the events that start a game and its turns."""

from dataclasses import replace
from typing import Any

from hexgame.engine.state import GameState, Harbor
from hexgame.engine.words import HarborType


def game_created(state: GameState, event: Any) -> None:
    """GameCreated: empty_state already contains everything in the event."""


def board_generated(state: GameState, event: Any) -> None:
    """BoardGenerated: install the generated board, its harbors and the robber entry (ROB-11)."""
    for entry in event.hexes:
        hex = state.topo.hex_index[entry["hex"]]
        state.board.hex_terrain[hex] = entry["terrain"]
        state.board.hex_number[hex] = entry["number"]
    state.board.harbors = [
        Harbor(edge=state.topo.edge_index[entry["edge"]], type=entry["type"]) for entry in event.harbors
    ]
    # BRD-06: the game's topology knows the harbor type at every Crossing.
    # Both ends of a harbor's Path give access to it, so both carry its type.
    vertex_harbor: list[HarborType | None] = [None] * len(state.topo.vertex_ids)
    for harbor in state.board.harbors:
        for vertex in state.topo.edge_vertices[harbor.edge]:
            if vertex_harbor[vertex] is None:  # a Crossing of two harbors keeps the first
                vertex_harbor[vertex] = harbor.type
    state.topo = replace(state.topo, vertex_harbor=tuple(vertex_harbor))
    deserts = [hex for hex, terrain in enumerate(state.board.hex_terrain) if terrain == "desert"]

    def position(hex: int) -> tuple[int, int]:
        parts = state.topo.hex_ids[hex].split(":")
        return int(parts[2]), int(parts[1])

    # ROB-11: the lowest (r, q) desert is the first entry.
    state.board.robber_entry_hex = min(deserts, key=position)


def decks_shuffled(state: GameState, event: Any) -> None:
    """DecksShuffled: replace the face-down decks with the event's order."""
    state.decks = {track: list(deck) for track, deck in event.decks.items()}


def seat_order_set(state: GameState, event: Any) -> None:
    """SeatOrderSet: record the randomly chosen first seat (SET-01)."""
    state.first_seat = event.first


def phase_started(state: GameState, event: Any) -> None:
    """PhaseStarted: record the phase, active seat and eligible knights."""
    state.turn.phase = event.phase
    state.turn.active = event.seat
    state.turn.eligible_knights = list(event.eligible_knights)


APPLY = {
    "GameCreated": game_created,
    "BoardGenerated": board_generated,
    "DecksShuffled": decks_shuffled,
    "SeatOrderSet": seat_order_set,
    "PhaseStarted": phase_started,
}
