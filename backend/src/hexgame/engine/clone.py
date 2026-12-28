"""A fast copy of a state. Bots copy states thousands of times."""

from copy import copy

from hexgame.engine.state import GameState


def clone(state: GameState) -> GameState:
    new = copy(state)  # topo, config and cards never change, so both states share them
    new.players = [copy(player) for player in state.players]
    for player in new.players:
        player.supply = dict(player.supply)
        player.hand = dict(player.hand)
        player.progress_hand = list(player.progress_hand)
        player.vp_cards = list(player.vp_cards)
        player.island_bonuses = list(player.island_bonuses)
        player.levels = dict(player.levels)
    board = new.board = copy(state.board)
    board.hex_terrain = list(board.hex_terrain)
    board.hex_number = list(board.hex_number)
    board.hex_discovered = list(board.hex_discovered)
    board.harbors = [copy(harbor) for harbor in board.harbors]
    board.buildings = {k: copy(v) for k, v in board.buildings.items()}
    board.knights = {k: copy(v) for k, v in board.knights.items()}
    board.routes = {k: copy(v) for k, v in board.routes.items()}
    new.bank = dict(state.bank)
    new.decks = {track: list(deck) for track, deck in state.decks.items()}
    turn = new.turn = copy(state.turn)
    turn.dice = copy(turn.dice)
    turn.eligible_knights = list(turn.eligible_knights)
    turn.promoted_knights = list(turn.promoted_knights)
    turn.built_ships = list(turn.built_ships)
    turn.rate_boosts = list(turn.rate_boosts)
    turn.exchange_targets = list(turn.exchange_targets)
    new.longest_route = copy(state.longest_route)
    new.longest_route.lengths = list(state.longest_route.lengths)
    new.metropolises = {k: copy(v) for k, v in state.metropolises.items()}
    new.flow = [copy(step) for step in state.flow]
    new.pending = [copy(decision) for decision in state.pending]
    new.trade_offers = {k: copy(v) for k, v in state.trade_offers.items()}
    for offer in new.trade_offers.values():
        offer.accepted = list(offer.accepted)
        offer.declined = list(offer.declined)
    new.displaced_knight = copy(state.displaced_knight)
    new.counters = dict(state.counters)
    return new
