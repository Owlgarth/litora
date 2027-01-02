"""Print a new board as text.

Usage: ./dev.sh proof map [--map the_bay] [--seed 1] [--all]     --all also shows what is under uncharted hexes
"""

import argparse
import sys

from hexgame.engine.new_game import new_game
from hexgame.engine.rng import seed_from
from hexgame.engine.scenario import load_scenario
from hexgame.engine.state import RulesConfig, SeatInfo

SHORT = {
    "hills": "Hi",
    "forest": "Fo",
    "pasture": "Pa",
    "fields": "Fi",
    "mountains": "Mo",
    "desert": "--",
    "gold": "Go",
    "sea": " ~ ",
}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--map", default="the_bay")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--players", type=int, choices=[3, 4, 5, 6])
    parser.add_argument("--all", action="store_true")
    args = parser.parse_args()
    scenario = load_scenario(args.map)
    seats = [SeatInfo("human")] * (args.players or scenario.data["players"]["max"])
    state, _ = new_game(RulesConfig(), scenario, seats, seed_from(args.seed))
    board, topo = state.board, state.topo
    places = {}
    for index, name in enumerate(topo.hex_ids):
        q, r = (int(part) for part in name.split(":")[1:])
        terrain, number = board.hex_terrain[index], board.hex_number[index]
        known = args.all or board.hex_discovered[index]
        text = SHORT[terrain] if terrain == "sea" else f"{SHORT[terrain]}{number or '':<2}" if known else "?? "
        places[r, 2 * q + r] = text.center(4)
    left = min(x for _, x in places)
    for r in sorted({r for r, _ in places}):
        row = {x: text for (y, x), text in places.items() if y == r}
        print(line(row, left))
    print("harbors: " + ", ".join(f"{topo.edge_ids[h.edge]} {h.type}" for h in board.harbors))
    print(f"robber enters at {topo.hex_ids[board.robber_entry_hex]}, pirate at {topo.hex_ids[board.pirate_entry_hex]}")
    print(f"seat {state.first_seat} begins, {sum(map(len, state.decks.values()))} progress cards")
    return 0


def line(row: dict[int, str], left: int) -> str:
    text = ""
    for x in sorted(row):
        text = text.ljust(3 * (x - left)) + row[x]
    return text.rstrip()


if __name__ == "__main__":
    sys.exit(main())
