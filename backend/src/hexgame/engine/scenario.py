"""The map files (SEA-41)."""

import json
from dataclasses import dataclass
from importlib.resources import files
from typing import cast

from hexgame.engine.map_schema import validate_map
from hexgame.engine.state import Topology
from hexgame.engine.topology import build_topology
from hexgame.engine.words import Json

FROM_THE_MAP = ("vp_target", "barbarian_track_length", "barbarian_first_track_length", "island_bonus_vp")


@dataclass(frozen=True, slots=True)
class Scenario:
    id: str
    data: Json
    topo: Topology

    def settings(self) -> Json:
        """The settings of a game that its map decides."""
        return {key: self.data[key] for key in FROM_THE_MAP if key in self.data}


def load_scenario(name: str) -> Scenario:
    text = files("hexgame.engine.scenarios").joinpath(f"{name}.json").read_text(encoding="utf-8")
    return scenario_from(cast(Json, json.loads(text)))


def scenario_from(data: Json) -> Scenario:
    validate_map(data)  # BRD-20: a map that fails cannot be played
    land = [(int(entry["q"]), int(entry["r"])) for entry in cast(list[Json], data["hexes"])]
    sea = [(int(entry["q"]), int(entry["r"])) for entry in cast(list[Json], data["sea_hexes"])]
    return Scenario(cast(str, data["id"]), data, build_topology(land, sea))


def hex_id(entry: Json) -> str:
    return f"h:{entry['q']}:{entry['r']}"
