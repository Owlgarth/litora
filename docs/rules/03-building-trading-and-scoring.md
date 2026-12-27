# Building, trading and scoring

This file defines what things cost, where they can be built, how trading works, and how a game is won. It is written
for developers.

- Every rule has a fixed ID, such as `BLD-10`. Code comments and test names use it. IDs are never reused or
  renumbered, so the numbering has gaps.
- The text uses the names players see. Words in `code style` are the ones used in the code.
- [Ships and islands](06-ships-and-islands.md) has the rules for the sea.

| Name in the game | In the code |
|---|---|
| Tile, Crossing, Path | `hex`, `vertex`, `edge` |
| Village | `settlement` |
| Rampart | `city_wall` |
| Warden | `knight` |
| Capital | `metropolis` |
| Bandit, Trader | `robber`, `merchant` |
| Ship, Gold Field | `ship`, `gold` |
| Hero's Laurel, Great Road | `defender_token`, `longest_route` |
| Explorer's Mark | `island_bonus` |
| Scholarship, Commerce, Statecraft | `science`, `trade`, `politics` |
| Clay, Timber, Fleece, Grain, Iron | `brick`, `lumber`, `wool`, `grain`, `ore` |
| Parchment, Silk, Coin | `paper`, `cloth`, `coin` |

## 1. Building

### 1.1 Costs

| ID | What | Cost |
|---|---|---|
| **BLD-01a** | Road | 1 Clay, 1 Timber |
| **BLD-01b** | Ship | 1 Timber, 1 Fleece |
| **BLD-01c** | Village | 1 Clay, 1 Timber, 1 Fleece, 1 Grain |
| **BLD-01d** | City, replacing a Village | 2 Grain, 3 Iron |
| **BLD-01e** | Rampart | 2 Clay |
| **BLD-01f** | Recruit a Militia | 1 Fleece, 1 Iron |
| **BLD-01g** | Promote a Warden by one level | 1 Fleece, 1 Iron |
| **BLD-01h** | Activate a Warden | 1 Grain |
| **BLD-01i** | City improvement to level `k` | `k` Parchment (Scholarship), Silk (Commerce) or Coin (Statecraft) |

- **BLD-02** The player pays the whole cost from their hand to the bank.
- **BLD-03** The player needs the piece in their supply (CMP-40). Everyone can see how many pieces each player has
  left.
- **BLD-04** All costs are defined in one place, `engine/constants.py`. Clients get them from the server in the game
  snapshot and never define their own.

### 1.2 Where things can be built

A Crossing holds at most one piece: a building or a Warden, from any player.

- **BLD-10** **Distance rule:** a Village or City cannot stand on a Crossing if there is a building on any of the
  Crossings next to it, whoever owns it. Wardens do not matter for this rule.
- **BLD-11** **Village:** outside setup, the Crossing must:
  - (a) be empty, without a building or a Warden. The player's own Warden is in the way too;
  - (b) touch land;
  - (c) follow the distance rule (BLD-10);
  - (d) touch at least one of the player's roads or ships.
- **BLD-12** **Road:** the Path must be empty, have land on at least one side, and connect to something the player
  owns at one of its ends. An end connects if:
  - the player has a building there, or
  - another of the player's roads ends there and no opponent has a building or Warden there. The player's own Warden
    does not get in the way.

  A ship is not enough: a road connects to it only through the player's building (SEA-07).
- **BLD-13** **City:** the player replaces one of their Villages with a City from their supply. The Village piece
  returns to their supply. A player with a laid-down City (BAR-12) must upgrade that one first.
- **BLD-14** A player may build a Village between two of an opponent's roads if BLD-11 allows it. This breaks the
  opponent's route (LR-02).
- **BLD-15** Ramparts are covered from WAL-01, Wardens from KN-01 and ships from SEA-05.

## 2. Harbors

- **TRD-01** A player can use a harbor if they have a building at either end of its Path. It works at once, even in the
  turn the building was placed.
- **TRD-02** A general harbor (`generic`) trades 3 identical cards of any type for 1. A resource harbor trades 2 for
  1, but only when giving its own resource.

## 3. Trading

### 3.1 With other players

- **TRD-10** Players trade only in the active player's Action phase, and one side is always the active player.
- **TRD-11** Resources and commodities can be traded in any mix. Progress cards cannot.
- **TRD-12** Both sides must give at least 1 card, and the same card type cannot be on both sides.
- **TRD-13** **How a trade works:**
  1. The active player makes an offer: `{give: {type: n}, receive: {type: n}, to: [seat…] | "all"}`. They can have 3
     offers open at once.
  2. Each player it is sent to answers `accept`, `decline` or `counter`. A counter declines the offer and makes a new
     one to the active player only. A player can accept only if they have the cards. Nobody is told why a player
     declined, and the game never declines for a player because they lack the cards.
  3. The other players can also make offers to the active player, with up to 2 open each, counters included. If the
     active player accepts one, the trade happens at once.
  4. For their own offer, the active player confirms one of the players who accepted, and the cards change hands in one
     step. Until then, a player can take back their acceptance. If either side can no longer pay, the trade fails with
     `TRADE_NO_LONGER_VALID`.
  5. An offer closes when it is confirmed or cancelled, when the turn ends, or when the player who made it can no
     longer pay.
  6. Open offers do not stop the active player. They can keep playing without waiting for the answers.
- **TRD-14** Everyone can see completed trades, including those with the bank: who traded, and which cards.

### 3.2 With the bank

- **TRD-20** In their Action phase, the active player can give the bank several cards of one type and take 1 card of
  any other type. They pay the lowest rate that applies to them:

| Giving | Normal | General harbor | Resource harbor | Trader | Commerce level 3 | Trade Winds card |
|---|---|---|---|---|---|---|
| A resource | 4 | 3 | 2, for the harbor's resource | 2, for the resource of the Trader's Tile | — | 2, for the chosen type |
| A commodity | 4 | 3 | — | — | 2 | 2, for the chosen type |

- **TRD-21** One command can combine several bank trades: `bank_trade{give: {type: count}, receive: {type: count}}`.
  It is valid when:
  - the number of cards given of each type is a multiple of the player's rate for it;
  - the player takes exactly as many cards as those trades pay for;
  - no card type is on both sides;
  - the bank has all the cards the player asks for.
- **TRD-22** A resource harbor works only when giving its resource, but the player can take a commodity for it. For
  example, 2 Timber buy 1 Parchment at a Timber harbor.

### 3.3 The Trader

- **TRD-30** The only way to take the Trader is to play a Trader card (`place_merchant`).
- **TRD-31** The player puts the Trader on a land Tile next to one of their buildings. The Tile must produce one
  particular resource, so the Wasteland and Gold Fields are not allowed. The Bandit may be on the same Tile.
- **TRD-32** The player who has the Trader trades the resource of its Tile at 2:1 (TRD-20) and has 1 extra VP.
- **TRD-33** When another player plays a Trader card, they move the Trader and take it over along with its VP. A
  player who already has it can play the card to move it.

## 4. The Great Road

- **LR-01** A player's route length is the number of roads and ships in the longest line they can follow without using
  one twice. The line may cross the same Crossing more than once.
- **LR-02** An opponent's building or Warden breaks a route. A line can end at that Crossing but cannot go through it.
  A player's own pieces never break their route.
- **LR-03** A line can go from a road to a ship, or back, only at a Crossing with the player's own building (SEA-07).
- **LR-04** The Great Road needs a length of at least 5 and is worth 2 VP.
- **LR-05** **Who has it**, checked after every change in length:
  - If nobody has it, a player takes it when they are the only one with the longest route and it is at least 5 long.
  - The player who has it keeps it while their route is at least 5 long and nobody else's is longer. A tie is not
    enough to take it from them.
  - When they lose it, it goes to the only player with the longest route, if that is at least 5 long. If there is a
    tie or nobody reaches 5, nobody has it.
- **LR-06** The engine recalculates every player's length whenever a road or ship is added, moved or removed, and
  whenever a building or Warden is placed, moved or removed. This includes setup and cards that affect roads, ships or
  Wardens. When a Warden leaves, a broken route can become whole again.

```python
def route_length(player) -> int:
    lengths = (longest_from(player, v, frozenset(), None) for v in vertices_touched_by(player))
    return max(lengths, default=0)


def longest_from(player, v, used, arrived_by) -> int:
    # A route can start at a blocked vertex, but it cannot continue through one.
    if used and occupied_by_opponent(player, v):
        return 0
    best = 0
    for edge in routes_at(player, v):  # the player's roads and ships at this vertex
        if edge in used:
            continue
        if arrived_by and kind(edge) != arrived_by and not own_building(player, v):
            continue  # a road and a ship need a building between them
        rest = longest_from(player, other_end(edge, v), used | {edge}, kind(edge))
        best = max(best, 1 + rest)
    return best
```

## 5. Victory points

- **VP-01** Players get VP from:

| Source | VP |
|---|---|
| Village, or a laid-down City (BAR-12) | 1 each |
| City | 2 each |
| Capital | 2 each, so its City is worth 4 in total |
| Great Road | 2 |
| Trader | 1 |
| Hero's Laurel | 1 each |
| Explorer's Mark | `island_bonus_vp` (1) each (SEA-22) |
| VP cards (`vp_science`, `vp_politics`) | 1 each |

- **VP-02** Everyone can see all VP. The engine always works them out from the game state with `compute_vp(state, p)`
  and never stores them as a counter. Tests compare the result with a separate count.
- **VP-03** Cards that compare VP (`take_from_leader`, `leader_gifts`, `leaders_discard`) use the VP at the moment the
  card takes effect.

## 6. End of the game

- **VP-10** The active player wins as soon as they reach the map's `vp_target` during their turn. The engine checks
  after every event in the turn, and at `TURN_START` before the roll.
- **VP-11** A player who reaches the target in someone else's turn does not win yet. They win when their own turn
  starts, if they still have enough VP.
- **VP-12** The winner ranks first and the others by VP. Players with equal VP share a rank. Ranks are only used for
  statistics.
- **VP-13** A game can also end without a winner: when all human players have left, or when the host ends a private
  game.
