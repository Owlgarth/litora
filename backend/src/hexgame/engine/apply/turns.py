"""Handlers for the events that start a game and its turns."""

from dataclasses import replace
from typing import Any

from hexgame.engine.apply.tools import move, take_piece
from hexgame.engine.state import Building, Dice, GameState, Harbor, RoutePiece, TurnState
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


def setup_piece_placed(state: GameState, event: Any) -> None:
    """SetupPiecePlaced: take the piece from the supply and put it on the board."""
    take_piece(state, event.seat, event.piece)
    if event.piece == "settlement":
        vertex = state.topo.vertex_index[event.at]
        state.board.buildings[vertex] = Building(event.seat, "settlement")
    elif event.piece == "city":
        vertex = state.topo.vertex_index[event.at]
        state.board.buildings[vertex] = Building(event.seat, "city")
    elif event.piece == "road":
        edge = state.topo.edge_index[event.at]
        state.board.routes[edge] = RoutePiece(event.seat, "road")
    elif event.piece == "ship":
        edge = state.topo.edge_index[event.at]
        state.board.routes[edge] = RoutePiece(event.seat, "ship")
    else:
        raise ValueError(f"not a setup piece: {event.piece}")


def starting_resources_granted(state: GameState, event: Any) -> None:
    """StartingResourcesGranted: move the granted cards from the bank to the player."""
    move(state, event.cards, None, event.seat)


def turn_started(state: GameState, event: Any) -> None:
    """TurnStarted: start with a clean TurnState (SET-09)."""
    state.turn = TurnState(number=event.turn, active=event.seat, phase="TURN_START")


def dice_set(state: GameState, event: Any) -> None:
    """DiceSet: the player chose two dice. The Event die is still open (DIC-02)."""
    state.turn.dice = Dice(event.marked, event.plain)


def dice_rolled(state: GameState, event: Any) -> None:
    """DiceRolled: save the dice and begin resolving them (DIC-01)."""
    state.turn.dice = Dice(event.marked, event.plain, event.event)
    state.turn.phase = "ROLL_RESOLUTION"
    state.counters["roll"] = event.roll_no


def barbarian_advanced(state: GameState, event: Any) -> None:
    """BarbarianAdvanced: move the Raider fleet (DIC-03)."""
    state.barbarian_position = event.position


def turn_ended(state: GameState, event: Any) -> None:
    """TurnEnded: TurnStarted installs the clean state for the next player (TRN-08)."""


def game_won(state: GameState, event: Any) -> None:
    """GameWon: record the result and end the game (VP-10)."""
    # rule: VP-10
    state.winner = event.winner
    state.turn.phase = "GAME_OVER"


APPLY = {
    "GameCreated": game_created,
    "BoardGenerated": board_generated,
    "DecksShuffled": decks_shuffled,
    "SeatOrderSet": seat_order_set,
    "PhaseStarted": phase_started,
    "SetupPiecePlaced": setup_piece_placed,
    "StartingResourcesGranted": starting_resources_granted,
    "TurnStarted": turn_started,
    "DiceSet": dice_set,
    "DiceRolled": dice_rolled,
    "BarbarianAdvanced": barbarian_advanced,
    "TurnEnded": turn_ended,
    "GameWon": game_won,
}
