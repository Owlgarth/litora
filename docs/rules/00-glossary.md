# Glossary

This file lists the names players see and the matching words in the code.

- Code, APIs and databases use the code words. They stay the same when a display name changes.
- Every display name that a player sees lives in the translation files (`frontend/src/i18n/<lang>/`), never in the
  code. This file has the English names. The other languages have theirs in their `names.json`.
- Players see the product as **Litora**, or **Litora: Sail and Settle** in full. Packages, Docker images and databases
  use the codename `hexgame`.

## 1. Board and players

| Name in the game | In the code | Meaning |
|---|---|---|
| Player | `player`, `seat` 0–3 | A seat at the table, taken by a human or a bot |
| Victory Point (VP) | `vp` | What players collect to win |
| Tile | `hex` | One hexagon of the board |
| Uncharted Tile | `undiscovered` | A land Tile whose terrain and number are still hidden |
| Crossing | `vertex` | A corner where Tiles meet |
| Path | `edge` | A side of a Tile |
| Number marker | `number_token` | The number that makes a Tile produce |
| Harbor | `harbor` | A place on the coast with better trade rates |

The code uses `active_player` for the player whose turn it is.

## 2. Terrain, resources and commodities

| Terrain | In the code | Resource | In the code | Commodity from Cities | In the code |
|---|---|---|---|---|---|
| Clay Pits | `hills` | Clay | `brick` | — | — |
| Woodland | `forest` | Timber | `lumber` | Parchment | `paper` |
| Meadow | `pasture` | Fleece | `wool` | Silk | `cloth` |
| Farmland | `fields` | Grain | `grain` | — | — |
| Highlands | `mountains` | Iron | `ore` | Coin | `coin` |
| Wasteland | `desert` | — | — | — | — |
| Gold Field | `gold` | any, the player chooses | — | — | — |
| Sea | `sea` | — | — | — | — |

- `RESOURCES = [brick, lumber, wool, grain, ore]`
- `COMMODITIES = [paper, cloth, coin]`
- `CARD_TYPES = RESOURCES + COMMODITIES`

## 3. Pieces and markers

| Name in the game | In the code |
|---|---|
| Road | `road` |
| Ship | `ship` |
| Village | `settlement` |
| City | `city` |
| Rampart | `city_wall` |
| Warden: Militia, Veteran, Champion | `knight`, level 1, 2, 3 |
| Capital: Scholar's, Merchant's, Sovereign's | `metropolis`, one each for `science`, `trade`, `politics` |
| Bandit | `robber` |
| Corsair | `pirate` |
| Trader | `merchant` |
| Raider fleet | `barbarians` |
| Hero's Laurel | `defender_token` |
| Explorer's Mark | `island_bonus` |
| Great Road | `longest_route` |

## 4. Dice

| Name in the game | In the code |
|---|---|
| Omen die | `marked_die` |
| Plain die | `plain_die` |
| Event die | `event_die` |
| Raiders (three faces of the Event die) | `ship` |
| Scholarship | `science` |
| Commerce | `trade` |
| Statecraft | `politics` |

## 5. Improvement tracks

| Level | Scholarship (`science`) | Commerce (`trade`) | Statecraft (`politics`) |
|---|---|---|---|
| 0 | Plain City | Plain City | Plain City |
| 1 | Scriptorium | Bazaar | Council Hut |
| 2 | Archive | Warehouse | Envoy House |
| 3 | Workshop | Caravanserai | Citadel |
| 4 | Observatory | Counting House | Tribunal |
| 5 | Academy | Exchange Hall | Senate |

## 6. Progress cards

[Progress cards](05-progress-cards.md) describes what each card does.

| Deck | Name in the game | In the code | Count |
|---|---|---|---|
| Scholarship | Loaded Fortune | `set_dice` | 2 |
| Scholarship | Master Builder | `discount_improvement` | 2 |
| Scholarship | Stonemasons | `free_wall` | 1 |
| Scholarship | Surveyor's Map | `swap_numbers` | 2 |
| Scholarship | Bountiful Harvest | `grain_harvest` | 2 |
| Scholarship | Civic Charter | `cheap_city` | 2 |
| Scholarship | Deep Veins | `ore_harvest` | 2 |
| Scholarship | Great Treatise | `vp_science` | 1 |
| Scholarship | Pathfinders | `free_roads` | 2 |
| Scholarship | Forge Masters | `free_promotions` | 2 |
| Commerce | Barter Fleet | `commodity_exchange` | 2 |
| Commerce | Levy | `take_from_leader` | 2 |
| Commerce | Trader | `place_merchant` | 6 |
| Commerce | Trade Winds | `trade_rate_boost` | 2 |
| Commerce | Corner the Market | `take_resource_type` | 4 |
| Commerce | Guild Embargo | `take_commodity_type` | 2 |
| Statecraft | Border Treaty | `remove_route` | 2 |
| Statecraft | Spy Ring | `steal_progress_card` | 3 |
| Statecraft | Rallying Cry | `activate_all_knights` | 2 |
| Statecraft | Conspiracy | `force_displace` | 2 |
| Statecraft | Tax Collector | `robber_tax` | 2 |
| Statecraft | Charter of Rights | `vp_politics` | 1 |
| Statecraft | Turncoat | `defect_knight` | 2 |
| Statecraft | Royal Feast | `leader_gifts` | 2 |
| Statecraft | Unrest | `leaders_discard` | 2 |

## 7. Other terms

| Term | Meaning |
|---|---|
| Building | A Village or a City. Wardens, roads and ships are not buildings. |
| Route | A player's connected roads and ships. An opponent's building or Warden on a Crossing interrupts it. |
| Open road or ship | One with at least one loose end. The Border Treaty card (`remove_route`) defines this exactly. |
| Home island | The island where the first buildings are placed. |
| Foreign island | Any other island. |
| Pips | How many of the 36 rolls of two dice give a number: 2→1, 3→2, 4→3, 5→4, 6→5, 8→5, 9→4, 10→3, 11→2, 12→1. |
| Bank | The cards that no player owns. |
| Supply | A player's own pieces that are not on the board. |
| Pending decision | A choice the game is waiting for before it can continue. |
| First attack | The Raider fleet's first attack of the game. The Bandit and the Corsair are not in play before it. |

## 8. Maps

| Name in the game | In the code |
|---|---|
| Four Corners | `four_corners` |
| The Bay | `the_bay` |
| Three Large Islands | `three_large_islands` |
| The Long Shore | `long_shore` |
