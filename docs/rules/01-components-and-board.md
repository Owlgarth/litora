# Components and board

This file defines the pieces, the board's coordinates and how each game's map is generated. It is written for
developers.

- Every rule has a fixed ID, such as `BRD-12`. Code comments and test names use it. IDs are never reused or
  renumbered, so the numbering has gaps.
- The text uses the names players see. Words in `code style` are the ones used in the code.
- [Ships and islands](06-ships-and-islands.md) has the rules for the sea.

| Name in the game | In the code |
|---|---|
| Tile, Crossing, Path | `hex`, `vertex`, `edge` |
| Number marker | `number_token` |
| Woodland, Meadow, Farmland | `forest`, `pasture`, `fields` |
| Clay Pits, Highlands, Wasteland | `hills`, `mountains`, `desert` |
| Village | `settlement` |
| Rampart | `city_wall` |
| Warden: Militia, Veteran, Champion | `knight`, level 1, 2, 3 |
| Capital | `metropolis` |
| Bandit, Trader | `robber`, `merchant` |
| Ship, Corsair | `ship`, `pirate` |
| Gold Field | `gold` |
| Raider fleet | `barbarians` |
| Hero's Laurel, Great Road | `defender_token`, `longest_route` |
| Omen die, Plain die, Event die | `marked_die`, `plain_die`, `event_die` |

## 1. Game setup options

- **CMP-01** The game always uses city improvements, Wardens, the Raider fleet, ships and islands. There is no simpler
  mode without them, but the engine should keep them in separate modules so that one could be added.
- **CMP-02** A game has 3 to 6 players. The map says how many can play on it (SEA-41). The starting VP target is 15. With 5 or
  6 players, turns work as with fewer (TRN-01).
- **CMP-03** Each seat is played by a human or a bot. A game needs at least one human, except for bot simulations
  started from the command line.

## 2. Components

### 2.1 Shared

| ID | Component | Quantity |
|---|---|---|
| **CMP-10** | Land Tiles on the home island | 19: 4 Woodland, 4 Meadow, 4 Farmland, 3 Clay Pits, 3 Highlands, 1 Wasteland. With 5 or 6 players 24: 5 Woodland, 5 Meadow, 5 Farmland, 4 Clay Pits, 4 Highlands, 1 Wasteland |
| **CMP-11** | Number markers on the home island | 18: one each of 2 and 12, two each of 3, 4, 5, 6, 8, 9, 10 and 11. With 5 or 6 players 23: one each of 2 and 12, two each of 6, 8 and 11, three each of 3, 4, 5, 9 and 10 |
| **CMP-12** | Harbors on the home island | With 4 players 9: four that trade any card 3:1, and one 2:1 harbor for each resource. With 3 players 8: only three that trade 3:1. With 5 or 6 players 11: five that trade 3:1, two 2:1 harbors for Fleece, and one for each other resource |
| **CMP-13** | Resource cards | 19 of each type, 95 in total. With 5 or 6 players 24 of each, 120 in total. They can run out (PRD-07) |
| **CMP-14** | Commodity cards | 12 of each type, 36 in total. With 5 or 6 players 18 of each, 54 in total. They can run out (PRD-07) |
| **CMP-15** | Progress cards | 54: 18 in each of the three decks (PC-01) |
| **CMP-16** | Capitals | 3, one for each track |
| **CMP-17** | Trader | 1 |
| **CMP-18** | Bandit | 1, not on the board at the start |
| **CMP-19** | Raider fleet | 1, on a track of `barbarian_track_length` (7) steps. With 5 or 6 players, 10 steps before the first attack (BAR-01) |
| **CMP-20** | Dice | Omen die and Plain die, both 1–6, and the Event die |
| **CMP-21** | Hero's Laurels | No limit |
| **CMP-22** | Great Road bonus | 1, worth 2 VP |
| **CMP-23** | Corsair | 1, not on the board at the start |

The six faces of the Event die are `ship`, `ship`, `ship`, `science`, `trade` and `politics`.

### 2.2 Each player's supply

| ID | Piece | Quantity |
|---|---|---|
| **CMP-30** | Roads | 15 |
| **CMP-31** | Villages | 5 |
| **CMP-32** | Cities | 4 |
| **CMP-33** | Ramparts | 3 |
| **CMP-34** | Wardens | 6: 2 Militia, 2 Veterans, 2 Champions |
| **CMP-35** | Improvement levels | One for each track, starting at 0 |
| **CMP-36** | Ships | 15 |

- **CMP-40** A player cannot build a piece they have none of in their supply.
- **CMP-41** Upgrading a Village to a City returns the Village piece to the player's supply. BAR-12 describes the one
  exception.

## 3. Board coordinates

### 3.1 Tiles

- **BRD-01** Tiles are pointy-top hexagons with axial coordinates `(q, r)`. The third coordinate follows from them: `s
  = -q - r`.
- **BRD-02** A Tile has six neighbours:

| Direction | Δq | Δr |
|---|---|---|
| E | +1 | 0 |
| NE | +1 | −1 |
| NW | 0 | −1 |
| W | −1 | 0 |
| SW | −1 | +1 |
| SE | 0 | +1 |

- **BRD-03** To draw a Tile, its centre is at `x = size·√3·(q + r/2)` and `y = size·1.5·r`, where `size` is the
  distance from the centre to a corner. The N corner is at `(x, y − size)` and the S corner at `(x, y + size)`. All
  six corners are at 30°, 90°, 150°, 210°, 270° and 330°.

### 3.2 Crossings

- **BRD-04** Every Crossing is the N or S corner of exactly one Tile position, even if that position is off the map.
  This gives each Crossing a single ID: `(q, r, "N")` or `(q, r, "S")`. The corners of Tile `(q, r)` are:

| Corner | Crossing ID |
|---|---|
| N | `(q, r, N)` |
| NE | `(q+1, r−1, S)` |
| SE | `(q, r+1, N)` |
| S | `(q, r, S)` |
| SW | `(q−1, r+1, N)` |
| NW | `(q, r−1, S)` |

| Crossing | Tiles it touches | Neighbouring Crossings |
|---|---|---|
| `(q, r, N)` | `(q, r)`, `(q, r−1)`, `(q+1, r−1)` | `(q+1, r−1, S)`, `(q, r−1, S)`, `(q+1, r−2, S)` |
| `(q, r, S)` | `(q, r)`, `(q−1, r+1)`, `(q, r+1)` | `(q, r+1, N)`, `(q−1, r+1, N)`, `(q−1, r+2, N)` |

### 3.3 Paths

- **BRD-05** Every Path is the NE, NW or W side of exactly one Tile position, which gives it a single ID: `(q, r,
  "NE")`, `(q, r, "NW")` or `(q, r, "W")`.

| Path | Ends at | Tiles on either side |
|---|---|---|
| `(q, r, NE)` | `(q, r, N)` and `(q+1, r−1, S)` | `(q, r)`, `(q+1, r−1)` |
| `(q, r, NW)` | `(q, r−1, S)` and `(q, r, N)` | `(q, r)`, `(q, r−1)` |
| `(q, r, W)` | `(q, r−1, S)` and `(q−1, r+1, N)` | `(q, r)`, `(q−1, r)` |

The other three sides of Tile `(q, r)` are E = `(q+1, r, W)`, SE = `(q, r+1, NW)` and SW = `(q−1, r+1, NE)`.

### 3.4 Topology

- **BRD-06** When a game is created, the engine builds a `Topology` object from the map's Tiles. It never changes
  during the game. It contains:
  - `vertices`: every Crossing that touches a Tile on the map. Each has an index from 0 and a string ID for the API,
    such as `"v:2:-1:N"`.
  - `edges`: every Path with both ends in `vertices` and at least one Tile on the map beside it. Each has an index and
    a string ID, such as `"e:0:1:NW"`.
  - Lookup arrays, with the number of entries for each item: `hex_vertices` (6), `hex_edges` (6), `vertex_hexes` (up
    to 3), `vertex_vertices` (up to 3), `vertex_edges` (up to 3), `edge_vertices` (2) and `edge_hexes` (up to 2).
  - `vertex_is_land`: the Crossing touches land.
  - `edge_is_land`: the Path has land on at least one side, so a road can be built there.
  - `edge_is_sea`: the Path lies between two Tiles of the map and at least one is sea, so a ship can be built there.
  - `vertex_harbor`: the harbor type at the Crossing, or null.
- **BRD-07** The server sends the topology once per game, in the game snapshot. All clients get the same one. They use
  the server's string IDs and never work out IDs themselves.

## 4. Generating the map

The positions of land, sea and harbors come from the map file (§5). BRD-08 to BRD-11 describe a plain 19-Tile board
that only the engine tests use.

- **BRD-22** Each game's seed decides what goes where. The engine shuffles the terrain onto the fixed Tile positions,
  places the Number markers, and shuffles the harbor types onto the fixed harbor positions. BRD-12 applies to the
  whole map and BRD-14 to the home island. The same seed always gives the same map.

### 4.1 Test board

- **BRD-08** Land covers every `(q, r)` with `max(|q|, |r|, |q+r|) ≤ 2`, which is 19 Tiles. The 18 positions at
  distance 3 are sea.
- **BRD-09** A coastal Path has land on one side and sea on the other. The test board has 30. They are numbered
  clockwise by the angle of their midpoint around `(0, 0)`, starting from north.
- **BRD-10** Nine harbors are placed along the coastal Paths. The first is at index `harbor_offset` (0–29), and the
  gaps between them are 3, 3, 4, 3, 3, 4, 3, 3 and 4, so no Crossing belongs to two harbors. The types from CMP-12 are
  shuffled onto these positions. Both ends of a harbor's Path give access to it.
- **BRD-11** The 19 terrains are shuffled onto the 19 land positions with the game's random number generator.
- **BRD-16** Retired. There is no fixed starter map. Tests use a fixed seed instead.

### 4.2 Number markers

- **BRD-12** Every land Tile except the Wasteland gets a Number marker, with these limits:
  - (a) A 6 or 8 is never next to another 6 or 8.
  - (b) Equal numbers are never next to each other. The setting `balance.no_adjacent_same_number` turns this off.
  - (c) A 2 or 12 is never next to another 2 or 12. A setting turns this off.
  - (d) A Gold Field never gets a 6 or 8.
- **BRD-13** The engine finds a valid layout by backtracking or by repeated seeded attempts. After 10,000 failed
  attempts, it drops limit (b) and logs a warning. The result is always the same for the same seed.
- **BRD-14** The `balanced` map profile is the default for casual games. It adds these limits:
  - The Tiles around a Crossing have at most 12 pips in total.
  - Each resource's total pips are within 35% of the average for all resources, taking its number of Tiles into
    account.
  - At most 2 Tiles of the same terrain are connected.

  If no layout is found in 2,000 attempts, only BRD-12 applies.
- **BRD-15** The Bandit does not start on the Wasteland. It is off the board until the first attack (ROB-10).

## 5. Map file

Each map (SEA-41) is a JSON file. It fixes the positions and lists the terrains and numbers that each game's seed distributes
(BRD-22). This example shows the format with only a few positions.

```jsonc
{
  "id": "the_bay",
  "version": 1,
  "name_key": "map.the_bay.name",            // key in the translation files
  "players": { "min": 3, "max": 4 },
  "vp_target": 15,
  "barbarian_track_length": 7,               // "barbarian_first_track_length" can give the first attack its own (BAR-01)
  "hexes": [                                 // positions only, no terrain or number
    { "q": 0, "r": 0, "island": 1 }
  ],
  "regions": [
    {
      "id": "home",
      "islands": [1],
      "discovered": true,                    // visible from the start, see SEA-33
      "terrain_pool": { "forest": 4, "pasture": 4, "fields": 4, "hills": 3, "mountains": 3, "desert": 1 },
      "number_pool": [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12]
    },
    {
      "id": "outer",
      "islands": [2, 3, 4, 5],
      "discovered": false,
      "terrain_pool": { "forest": 2, "pasture": 2, "fields": 3, "hills": 2, "mountains": 3, "gold": 2 },
      "number_pool": [3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11]
    }
  ],
  "constraints": ["no_adjacent_6_8", "no_adjacent_same_number", "no_adjacent_2_12", "no_6_8_on_gold"],
  "profile": "balanced",
  "sea_hexes": [{ "q": 3, "r": 0 }],
  "harbors": {
    "positions": [
      { "q": 3, "r": 0, "side": "W" },
      { "q": 2, "r": -2, "side": "NW", "min_players": 4 } // left out with 3 players, see SEA-02
    ],
    "types": { "generic": 4, "brick": 1, "lumber": 1, "wool": 1, "grain": 1, "ore": 1 }
  },
  "robber_entry_hex": "first_desert",        // see ROB-11
  "pirate_entry_hex": { "q": 3, "r": -1 },   // see SEA-18
  "setup": { "allowed_islands": [1] },       // see SEA-20
  "island_bonus_vp": 1                       // see SEA-22
}
```

- **BRD-20** The engine checks every map file against a JSON Schema when it starts. A map that fails cannot be played.
- **BRD-21** If the file leaves out the `island` numbers, the engine works them out. Land Tiles that are connected
  belong to the same island.

## 6. Probabilities

| Roll | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Pips (chances in 36) | 1 | 2 | 3 | 4 | 5 | 6 | 5 | 4 | 3 | 2 | 1 |

- The Event die shows Raiders half of the time, and each track (Scholarship, Commerce, Statecraft) one time in six.
- The Raider fleet attacks every 14 rolls on average, counting all players' rolls.
- On each roll, a player at level `L` of a track (1 or higher) has a chance of `(L + 1) / 36` to draw one of its
  progress cards.
