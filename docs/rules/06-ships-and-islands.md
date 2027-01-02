# Ships and islands

This file defines ships, Gold Fields, the Corsair, and exploring and settling other islands. It is written for
developers.

- Every rule has a fixed ID, such as `SEA-10`. Code comments and test names use it. IDs are never reused or
  renumbered, so the numbering has gaps.
- The text uses the names players see. Words in `code style` are the ones used in the code.

| Name in the game | In the code |
|---|---|
| Ship, Road | `ship`, `road` |
| Corsair, Bandit | `pirate`, `robber` |
| Gold Field | `gold` |
| Uncharted Tile | `undiscovered` |
| Explorer's Mark | `island_bonus` |
| Tile, Crossing, Path | `hex`, `vertex`, `edge` |
| Village | `settlement` |
| Warden | `knight` |
| Raider fleet | `barbarians` |
| Great Road | `longest_route` |
| Timber, Fleece | `lumber`, `wool` |

- **SEA-00** Whatever a road does for Wardens, progress cards and the Great Road, a ship does too, unless a rule says
  otherwise.

## 1. The maps

- **SEA-41** The game has four maps. Three are for 3 or 4 players, and The Long Shore is for 5 or 6. The host chooses one before
  the game starts. On each map,
  land, sea, islands and harbors are always in the same places. Each game's seed decides the terrain, the numbers and
  the harbor types (BRD-22).

| Map | Players | File | Foreign islands |
|---|---|---|---|
| Four Corners | 3-4 | `scenarios/four_corners.json` | 4, with 4, 4, 3 and 3 Tiles |
| The Bay | 3-4 | `scenarios/the_bay.json` | 4, with 4, 4, 3 and 3 Tiles |
| Three Large Islands | 3-4 | `scenarios/three_large_islands.json` | 3, with 5, 5 and 4 Tiles |
| The Long Shore | 5-6 | `scenarios/long_shore.json` | 6, with 6, 5, 5, 4, 4 and 3 Tiles |

The maps for 3 or 4 players have 19 Tiles and 9 harbors on the home island (8 with 3 players) and 14 Tiles on the foreign
islands, with the same terrains and numbers to distribute. The Long Shore has 24 Tiles and 11 harbors on the home island and
27 Tiles on the foreign islands, 4 of them Gold Fields. On every map, a single ship can reach every foreign island from the
home island.

- **SEA-01** The map consists of land Tiles and sea Tiles. Connected land Tiles form an island, unless the map file
  assigns them to islands itself (`hexes[].island`).
- **SEA-02** The map file lists the position of every harbor. With 3 players, the position marked `min_players: 4` stays
  empty, and one general harbor less is distributed (CMP-12). It is the same position in every game on that map.
- **SEA-03** What can be built on a Path depends on the Tiles on either side:

| Tiles | Road | Ship |
|---|---|---|
| Land and land | yes | no |
| Land and sea | yes | yes |
| Sea and sea | no | yes |

  A Path holds one piece, so a road and a ship cannot share it.
- **SEA-04** Buildings stand only on Crossings that touch land. A Warden can stand on any Crossing its owner's routes
  reach, even in open sea (SEA-26).

## 2. Ships

### 2.1 Building

- **SEA-05** A ship costs 1 Timber and 1 Fleece. Each player has 15.
- **SEA-06** A ship needs an empty Path that allows ships (SEA-03) and does not border the Corsair's Tile (SEA-19). At
  one of its ends, the player must have:
  - a building, or
  - another ship, with no opponent's building or Warden on that Crossing.
- **SEA-07** **Where roads meet ships:** a player's road and ship are connected only through a Crossing with that
  player's own building. This matters for building (BLD-12, SEA-06), for the Great Road (LR-03) and for Wardens on the
  move (KN-23).
- **SEA-08** A ship that reaches land lets the player build a Village there (BLD-11).
- **SEA-09** Apart from SEA-00 and SEA-07, a ship does not count as a road.

### 2.2 Moving

- **SEA-10** A player can move one of their ships if:
  - (a) it was not built this turn;
  - (b) it does not border the Corsair's Tile;
  - (c) it has a loose end, where the player has no other piece: no building, Warden, ship or road;
  - (d) each of the player's Wardens still touches one of their roads or ships once the ship is gone.

  A ship in an unbroken line between two of the player's buildings has no loose end, so it stays where it is.
- **SEA-11** The ship goes to any other Path where the player could build one (SEA-06). The engine checks this as if
  the ship had already left its old place.
- **SEA-12** A player can move one ship per turn, in their Action phase. It is free.
- **SEA-13** Moving a ship can change the Great Road, so the lengths are recalculated (LR-06).

## 3. Gold Fields

- **SEA-15** When a Gold Field produces, its neighbours choose what they get:
  - A Village gets 1 resource of its owner's choice.
  - A City gets 2 resources of its owner's choice, the same or different.
  - Nobody gets commodities from a Gold Field.
  - The choices come after the rest of the production. The pending decision is `choose_gold_resources`.
  - Players choose at the same time if the bank has at least as many cards of every resource as all of them may take
    together. Otherwise, they choose one after another, in turn order from the active player, from what the bank has
    left.
  - A Gold Field with the Bandit on it does not produce.
  - The Trader cannot stand on a Gold Field (TRD-31).
- **SEA-42** Gold Fields are only on the outer islands, never on the home island. Like every Tile there, they start as
  Uncharted Tiles and have to be discovered (SEA-33).

## 4. The Corsair

- **SEA-23** The Corsair stands only on sea Tiles, and the Bandit only on land Tiles.
- **SEA-18** The Corsair starts off the board. After the first attack, it enters on the map's `pirate_entry_hex`, at
  the same time as the Bandit (BAR-16).
- **SEA-16** After the first attack, a player who rolls a 7 moves either the Bandit (ROB-04) or the Corsair. The
  Corsair goes to a different sea Tile. The player then takes 1 random resource or commodity from an opponent with a
  ship beside that Tile, choosing the opponent as in ROB-05.
- **SEA-17** A Warden on one of the 6 Crossings of the Corsair's Tile can chase the Corsair away. This works like
  SEA-16, and the Warden becomes inactive as in KN-32.
- **SEA-19** Ships cannot be built on, moved to or moved from the Paths around the Corsair's Tile.
- **SEA-29** The Tax Collector card (`robber_tax`) moves only the Bandit.

## 5. Settling other islands

- **SEA-20** The first buildings go on the home island, listed in the map file as `setup.allowed_islands`. Every other
  island is foreign.
- **SEA-21** On the coast, the piece placed next to a first building can be a ship rather than a road.
- **SEA-22** A player who builds their first Village on a foreign island gets an Explorer's Mark, worth
  `island_bonus_vp` VP (1). Each player can earn one on every foreign island, even if others have settled there
  before.
- **SEA-30** The map's `vp_target` is the final number of VP needed to win. Nothing is added to it for playing with
  ships.

## 6. Uncharted Tiles

- **SEA-33** All land Tiles outside the home island start as Uncharted Tiles. Players can see the shape of every
  island and all harbors, but not the terrain or number of an Uncharted Tile.
- **SEA-34** The game's seed decides what is on every Tile when the game is created (BRD-22). Exploring only reveals
  it.
- **SEA-35** An Uncharted Tile is revealed as soon as any player's ship or road reaches one of its 6 Crossings. The
  piece can be newly built or moved there, or placed during setup (SEA-21). The Tile is revealed before anything else
  happens.
- **SEA-36** A revealed Tile is visible to everyone for the rest of the game, even if the piece that revealed it
  leaves.
- **SEA-37** **Reward:** the player whose piece reveals a Tile gets 1 of its resource from the bank. For a Gold Field,
  they choose the resource (`choose_gold_resources`). The Wasteland gives nothing, and neither does an empty bank. If
  one piece reveals several Tiles, they are handled in order of their Tile IDs. The setting `discovery_reward` turns
  rewards off. A piece placed during setup earns the reward too.
- **SEA-38** The Bandit cannot be moved to an Uncharted Tile, and the Surveyor's Map card (`swap_numbers`) cannot
  choose one. An Uncharted Tile never produces, because no building can stand next to it before it is revealed.
- **SEA-39** The server never sends the terrain or number of an Uncharted Tile to a client or a bot. Everyone does
  know which terrains and numbers the outer islands have in total, so players can work out what is still hidden.

## 7. Wardens, raiders and cards at sea

- **SEA-25** The Raider fleet attacks all islands at once. All Cities and all active Wardens on the board count
  (BAR-03, BAR-04).
- **SEA-26** Wardens travel along their owner's roads and ships (KN-23). They can stop on an empty Crossing in open
  sea.
- **SEA-27** A Warden can be recruited on an empty Crossing next to one of the player's ships (KN-10).
- **SEA-28** The Border Treaty card (`remove_route`) can also remove an open ship. A player who removes their own
  piece can only replace it with the same kind: a ship for a ship, a road for a road.
- **SEA-31** The Pathfinders card (`free_roads`) gives 2 roads, 2 ships, or one of each.
