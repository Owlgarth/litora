"""What one player may know: the view of a position and of each event (H-1 to H-4).

The browser and the bots get exactly this. Nothing here shares a list or a dictionary with the state.
"""

from typing import cast

from hexgame.engine.constants import TRACKS
from hexgame.engine.events import Event
from hexgame.engine.legal_actions import legal_actions
from hexgame.engine.queries import hand_size, knights_of
from hexgame.engine.rules.barbarians import contributions, strength
from hexgame.engine.rules.robber import hand_limit
from hexgame.engine.rules.trading import harbors_of
from hexgame.engine.scoring import vp_breakdown
from hexgame.engine.serialize import to_plain
from hexgame.engine.state import GameState, Topology
from hexgame.engine.view import (
    BoardView,
    LegalActions,
    MapShape,
    MetaView,
    MetropolisView,
    OfferView,
    PlayerPublic,
    SeenEvent,
    View,
)
from hexgame.engine.words import HarborType, Json, Track

HARBOR_ORDER: tuple[HarborType, ...] = ("generic", "brick", "lumber", "wool", "grain", "ore")


def project_view(state: GameState, seat: int) -> View:
    """Everything that the seat may know about the position, and nothing else."""
    me = state.players[seat]
    return {
        "meta": _meta(state),
        "board": _board(state),
        "players": [_player(state, number) for number in range(len(state.players))],
        "me": {
            "seat": seat,
            "hand": dict(me.hand),
            "progress": [{"card_id": card, "card_type": state.cards[card]} for card in me.progress_hand],
        },
        # What a decision is about stands only in `legal.decisions` of the player who has to decide.
        "pending": [
            {"id": decision.id, "kind": decision.kind, "seat": decision.seat, "count": decision.count}
            for decision in state.pending
            if decision.answer is None
        ],
        "offers": [_offer(state, name) for name in state.trade_offers],
        "barbarians": {
            "position": state.barbarian_position,
            "length": state.config.barbarian_track_length,
            "strength": strength(state),
            "defence": sum(contributions(state).values()),
            "attacks": state.attacks_count,
        },
        "bank": {"cards": dict(state.bank), "decks": {track: len(state.decks[track]) for track in TRACKS}},
        "longest_route": {"holder": state.longest_route.holder, "lengths": list(state.longest_route.lengths)},
        "metropolises": {track: _metropolis(state, track) for track in TRACKS},
        # `to_plain` also copies the open questions, which are a part of the state.
        "legal": cast(LegalActions, to_plain(legal_actions(state, seat))),
    }


def _meta(state: GameState) -> MetaView:
    turn, dice = state.turn, state.turn.dice
    return {
        "scenario_id": state.scenario_id,
        "seq": state.seq,
        "phase": turn.phase,
        "active": turn.active,
        "turn": turn.number,
        "dice": {"marked": dice.marked, "plain": dice.plain, "event": dice.event} if dice else None,
        "winner": state.winner,
        "vp_target": state.config.vp_target,
    }


def _board(state: GameState) -> BoardView:
    board, topo = state.board, state.topo
    merchant, owner = board.merchant_hex, board.merchant_owner
    return {
        "hexes": [
            {
                "id": name,
                # rule: SEA-39. Nobody learns what lies on an Uncharted Tile, but everybody sees the islands.
                "terrain": board.hex_terrain[hex] if board.hex_discovered[hex] else None,
                "number": board.hex_number[hex] if board.hex_discovered[hex] else None,
                "island": board.hex_island[hex],
            }
            for hex, name in enumerate(topo.hex_ids)
        ],
        "harbors": [{"edge": topo.edge_ids[harbor.edge], "type": harbor.type} for harbor in board.harbors],
        "robber": None if board.robber_hex is None else topo.hex_ids[board.robber_hex],
        "pirate": None if board.pirate_hex is None else topo.hex_ids[board.pirate_hex],
        "merchant": None if merchant is None or owner is None else {"hex": topo.hex_ids[merchant], "owner": owner},
        "buildings": [
            {
                "vertex": topo.vertex_ids[vertex],
                "owner": building.owner,
                "kind": building.kind,
                "wall": building.wall,
                "metropolis": building.metropolis,
                "laid_down": building.laid_down,
            }
            for vertex, building in sorted(board.buildings.items(), key=lambda item: item[0])
        ],
        "knights": [
            {
                "id": knight.id,
                "vertex": topo.vertex_ids[vertex],
                "owner": knight.owner,
                "level": knight.level,
                "active": knight.active,
                "can_act": knight.active and knight.id in state.turn.eligible_knights,
            }
            for vertex, knight in sorted(board.knights.items(), key=lambda item: item[0])
        ],
        "routes": [
            {"edge": topo.edge_ids[edge], "owner": piece.owner, "kind": piece.kind}
            for edge, piece in sorted(board.routes.items(), key=lambda item: item[0])
        ],
    }


def _player(state: GameState, seat: int) -> PlayerPublic:
    """What everybody sees of a player. The hands are only numbers."""
    player, parts = state.players[seat], vp_breakdown(state, seat)
    knights, harbors = [knight for _, knight in knights_of(state, seat)], harbors_of(state, seat)
    return {
        "seat": seat,
        "controller": player.controller,
        "difficulty": player.difficulty,
        "resigned": player.resigned,
        "vp": sum(parts.values()),
        "vp_parts": dict(parts),
        "hand_count": hand_size(state, seat),
        "hand_limit": hand_limit(state, seat),
        "progress_count": len(player.progress_hand),
        "vp_cards": [state.cards[card] for card in player.vp_cards],
        "defender_tokens": player.defender_tokens,
        "island_bonuses": list(player.island_bonuses),
        "levels": dict(player.levels),
        "supply": dict(player.supply),
        "harbors": [harbor for harbor in HARBOR_ORDER if harbor in harbors],
        "route_length": state.longest_route.lengths[seat],
        "knights_active": sum(knight.level for knight in knights if knight.active),
        "knights_total": sum(knight.level for knight in knights),
    }


def _offer(state: GameState, name: str) -> OfferView:
    offer = state.trade_offers[name]
    return {
        "id": offer.id,
        "seat": offer.seat,
        "give": dict(offer.give),
        "receive": dict(offer.receive),
        "to": list(offer.to),
        "replies_to": offer.replies_to,
        "accepted": list(offer.accepted),
        "declined": list(offer.declined),
    }


def _metropolis(state: GameState, track: Track) -> MetropolisView | None:
    metropolis = state.metropolises.get(track)
    if metropolis is None:
        return None
    vertex = state.topo.vertex_ids[metropolis.vertex]
    return {"owner": metropolis.owner, "vertex": vertex, "permanent": metropolis.permanent}


def project_event(event: Event, seat: int, seq: int) -> SeenEvent | None:
    """What the seat learns about an event. None means nothing at all, so a player's numbers can have gaps."""
    allowed = event.seen_by()
    content = event if allowed is None or seat in allowed else event.public()
    if content is None:
        return None
    return {"seq": seq, "type": event.type, "payload": cast(Json, to_plain(content))}


def map_shape(topo: Topology) -> MapShape:
    """The parts of the map that never change. The browser gets them once."""
    places = [tuple(int(part) for part in name.split(":")[1:]) for name in topo.hex_ids]
    return {
        "hexes": [
            {
                "id": name,
                "q": places[hex][0],
                "r": places[hex][1],
                "sea": not topo.hex_is_land[hex],
                "vertices": [topo.vertex_ids[vertex] for vertex in topo.hex_vertices[hex]],
                "edges": [topo.edge_ids[edge] for edge in topo.hex_edges[hex]],
            }
            for hex, name in enumerate(topo.hex_ids)
        ],
        "edges": [
            {"id": name, "vertices": [topo.vertex_ids[vertex] for vertex in topo.edge_vertices[edge]]}
            for edge, name in enumerate(topo.edge_ids)
        ],
    }
