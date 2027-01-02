"""What has to be true after every event, whatever happens in the game. A broken rule is a bug in the engine."""

from collections import Counter

from hexgame.engine.constants import CARD_TYPES, SUPPLY, TRACKS, cards_in_game
from hexgame.engine.state import GameState


def check_invariants(state: GameState) -> list[str]:
    """Every broken rule as a sentence. An empty list means that everything is right."""
    return [
        *_cards(state),
        *_progress_cards(state),
        *_pieces(state),
        *_places(state),
        *_routes(state),
        *_special_pieces(state),
    ]


def _cards(state: GameState) -> list[str]:
    problems = []
    wanted = cards_in_game(len(state.players))
    for card in CARD_TYPES:
        total = state.bank.get(card, 0) + sum(player.hand.get(card, 0) for player in state.players)
        if total != wanted[card]:
            problems.append(f"there are {total} {card} instead of {wanted[card]}")
    piles = [("the bank", state.bank), *((f"seat {seat}", p.hand) for seat, p in enumerate(state.players))]
    problems += [f"{who} has {n} {card}" for who, pile in piles for card, n in pile.items() if n < 0]
    problems += [f"{who} has an entry of 0 for {card}" for who, pile in piles for card, n in pile.items() if n == 0]
    return problems


def _progress_cards(state: GameState) -> list[str]:
    where = [card for track in TRACKS for card in state.decks[track]]
    for player in state.players:
        where += player.progress_hand + player.vp_cards
    if state.card_in_play:
        where.append(state.card_in_play)
    if sorted(where) != sorted(state.cards):
        wrong = sorted((Counter(where) - Counter(state.cards)) + (Counter(state.cards) - Counter(where)))
        return [f"progress cards missing or twice: {', '.join(wrong)}"]
    others = [seat for seat in range(len(state.players)) if seat != state.turn.active]
    if state.pending or state.flow or state.turn.phase == "GAME_OVER":
        return []
    return [
        f"seat {seat} holds more than 4 progress cards" for seat in others if len(state.players[seat].progress_hand) > 4
    ]


def _pieces(state: GameState) -> list[str]:
    board, problems = state.board, []
    for seat, player in enumerate(state.players):
        used: Counter[str] = Counter(piece.kind for piece in board.routes.values() if piece.owner == seat)
        for building in board.buildings.values():
            if building.owner == seat:
                used["city" if building.laid_down else building.kind] += 1
                used["city_wall"] += building.wall
        knights = [*board.knights.values(), *([state.displaced_knight] if state.displaced_knight else [])]
        used.update(f"knight_{knight.level}" for knight in knights if knight.owner == seat)
        for kind, total in SUPPLY.items():
            if player.supply[kind] + used[kind] != total or player.supply[kind] < 0:
                problems.append(f"seat {seat}: {player.supply[kind]} {kind} in supply and {used[kind]} on the board")
    return problems


def _places(state: GameState) -> list[str]:
    board, topo, problems = state.board, state.topo, []
    for vertex, building in board.buildings.items():
        name = topo.vertex_ids[vertex]
        if vertex in board.knights:
            problems.append(f"{name} has a building and a knight")
        if any(near in board.buildings for near in topo.vertex_vertices[vertex]):
            problems.append(f"{name} is too close to another building (BLD-10)")
        if not topo.vertex_is_land[vertex]:
            problems.append(f"{name} has a building at sea")
        if building.kind != "city" and (building.wall or building.metropolis):
            problems.append(f"{name} has a wall or a metropolis without a city")
        if building.laid_down and building.kind != "settlement":
            problems.append(f"{name} is laid down but counts as a city")
    for vertex in [*board.buildings, *board.knights]:
        if any(not board.hex_discovered[hex] for hex in topo.vertex_hexes[vertex]):
            problems.append(f"{topo.vertex_ids[vertex]} touches an uncharted hex (SEA-35)")
    if len({knight.id for knight in board.knights.values()}) != len(board.knights):
        problems.append("two knights have the same ID")
    return problems


def _routes(state: GameState) -> list[str]:
    board, topo, problems = state.board, state.topo, []
    for edge, piece in board.routes.items():
        allowed = topo.edge_is_land if piece.kind == "road" else topo.edge_is_sea
        if not allowed[edge]:
            problems.append(f"a {piece.kind} cannot be on {topo.edge_ids[edge]}")
        for vertex in topo.edge_vertices[edge]:
            if any(not board.hex_discovered[hex] for hex in topo.vertex_hexes[vertex]):
                problems.append(f"{topo.edge_ids[edge]} ends at an uncharted hex (SEA-35)")
    return problems


def _special_pieces(state: GameState) -> list[str]:
    board, topo, problems = state.board, state.topo, []
    if board.robber_hex is not None and not (
        topo.hex_is_land[board.robber_hex] and board.hex_discovered[board.robber_hex]
    ):
        problems.append("the robber is not on a known land hex")
    if board.pirate_hex is not None and topo.hex_is_land[board.pirate_hex]:
        problems.append("the pirate is on land")
    if (board.robber_hex is None) != (state.attacks_count == 0):
        problems.append("the robber comes with the first attack (BAR-16)")
    if (board.merchant_hex is None) != (board.merchant_owner is None):
        problems.append("the merchant has a hex but no owner, or the other way round")
    for track, metropolis in state.metropolises.items():
        building = board.buildings.get(metropolis.vertex)
        if not building or building.owner != metropolis.owner or building.metropolis != track:
            problems.append(f"the metropolis for {track} is not on a city of its owner")
    if sum(1 for b in board.buildings.values() if b.metropolis) != len(state.metropolises):
        problems.append("the metropolises on the board and in the list differ")
    return problems
