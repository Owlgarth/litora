# Setup, turns and production

This file defines how a game starts, what happens in a turn, how the dice work, and what happens on a 7. It is written
for developers.

- Every rule has a fixed ID, such as `PRD-07`. Code comments and test names use it. IDs are never reused or
  renumbered, so the numbering has gaps.
- The text uses the names players see. Words in `code style` are the ones used in the code.
- [Ships and islands](06-ships-and-islands.md) has the rules for the sea.

| Name in the game | In the code |
|---|---|
| Tile, Crossing, Path | `hex`, `vertex`, `edge` |
| Number marker | `number_token` |
| Village | `settlement` |
| Rampart | `city_wall` |
| Warden | `knight` |
| Capital | `metropolis` |
| Bandit, Trader | `robber`, `merchant` |
| Ship, Corsair | `ship`, `pirate` |
| Gold Field | `gold` |
| Raider fleet | `barbarians` |
| Great Road | `longest_route` |
| Omen die, Plain die, Event die | `marked_die`, `plain_die`, `event_die` |
| Scholarship, Commerce, Statecraft | `science`, `trade`, `politics` |
| Woodland, Meadow, Farmland | `forest`, `pasture`, `fields` |
| Clay Pits, Highlands, Wasteland | `hills`, `mountains`, `desert` |
| Clay, Timber, Fleece, Grain, Iron | `brick`, `lumber`, `wool`, `grain`, `ore` |
| Parchment, Silk, Coin | `paper`, `cloth`, `coin` |

## 1. Starting a game

- **SET-01** The engine picks the first player at random. The others follow clockwise, in seat order.
- **SET-02** At the start:
  - The Raider fleet is at position 0, and the Bandit and the Corsair are off the board.
  - Every player is at level 0 on all three improvement tracks.
  - Nobody has the Trader, a Capital or the Great Road.
  - Each of the three progress decks is shuffled on its own and lies face down.

### 1.1 First buildings

- **SET-03** **Round 1**, in seat order: each player places 1 Village, then 1 road next to it.
- **SET-04** **Round 2**, in reverse order, so the last player goes first: each player places 1 City, then 1 road next
  to it.
- **SET-05** The Crossing must be empty, touch land, follow the distance rule (BLD-10) and lie on an island where the
  map allows setup. It does not have to touch a road.
- **SET-06** The road must touch the building placed in the same step. On the coast, the player may place a ship
  instead (SEA-21).
- **SET-07** **Starting resources:** after placing their City, the player gets 1 resource for each Tile around it that
  produces one. They get no commodities and nothing extra for having a City.
  For a Gold Field, they choose the resource. This cannot happen on the current map (SEA-42).
- **SET-08** The Village from round 1 gives no starting resources.
- **SET-09** When the last City and road are placed, the first player's turn begins (`TURN_START`).

## 2. Turns

```mermaid
stateDiagram-v2
    [*] --> SETUP_R1
    SETUP_R1 --> SETUP_R2: everyone has placed a Village and a road
    SETUP_R2 --> TURN_START: everyone has placed a City and a road
    TURN_START --> ROLL_RESOLUTION: roll_dice
    ROLL_RESOLUTION --> PRODUCTION: Event die resolved, total is not 7
    ROLL_RESOLUTION --> SEVEN: Event die resolved, total is 7
    PRODUCTION --> ACTION
    SEVEN --> ACTION
    ACTION --> TURN_START: end_turn, next seat
    TURN_START --> GAME_OVER: active player reached the VP target
    ROLL_RESOLUTION --> GAME_OVER
    PRODUCTION --> GAME_OVER
    SEVEN --> GAME_OVER
    ACTION --> GAME_OVER
```

Any state can pause for a **pending decision**, such as a discard or a choice of card. Until it is answered, the
engine accepts only commands that answer it. Trading, building and playing cards have to wait.

- **TRN-01** A turn has three phases: **roll**, **production**, **action**.
- **TRN-02** **Before the roll** (`TURN_START`), the active player may play the Loaded Fortune card (`set_dice`). The
  only other thing they can do is roll (`roll_dice`).
- **TRN-03** The Event die is dealt with completely **before** production (DIC-03 to DIC-08). That includes an attack,
  progress card draws, and every decision they lead to.
- **TRN-04** In the **Action phase** (`ACTION`), the active player may do these things in any order, as often as their
  cards and the limits allow:
  - trade with the bank and with other players
  - build roads, ships, Villages, Cities and Ramparts, and buy city improvements
  - move one ship (SEA-12)
  - recruit, promote and activate Wardens, and act with the ones that can act (KN-20)
  - play progress cards, except Loaded Fortune and VP cards
  - discard progress cards, but only while they hold more than 4 (DIC-07)
  - end the turn
- **TRN-05** When the Action phase begins, the engine notes which of the active player's Wardens are active. Only
  those can act this turn (KN-20).
- **TRN-06** The active player can end their turn only when:
  - (a) no decision is pending;
  - (b) they hold at most 4 progress cards, not counting VP cards;
  - (c) free roads and ships from a card have been placed or given up.
- **TRN-07** When the turn ends, everything that lasts for one turn ends too: rates from the Trade Winds card
  (`trade_rate_boost`), unused offers from the Barter Fleet card (`commodity_exchange`), the record of which Wardens
  were promoted and which ships were built or moved, and the list from TRN-05.
- **TRN-08** The next player clockwise becomes active and starts at `TURN_START`.
- **TRN-09** Players can build, play cards and trade only in the active player's Action phase. The other players can
  only answer pending decisions, answer trade offers, and make offers to the active player (TRD-13).
- **TRN-10** **Deciding at the same time:** when several players have to decide about the same event, such as
  discarding on a 7, they all decide at once, unless a rule says otherwise. The game continues when everyone has
  answered. The results apply in turn order from the active player.
- **TRN-11** **Time limits** are off by default. The host can turn them on when creating the game. A limit cannot be
  shorter than 120 seconds.
  - `turn_timeout_s` (`null`, no limit) limits a turn. When time runs out, the engine discards any progress cards over
    the limit, lowest value first, and ends the turn.
  - `decision_timeout_s` (`null`, no limit) limits a pending decision. When time runs out, the Easy bot answers.
  - After `afk_takeover_after` (3) timeouts in a row, a bot plays the seat until the player returns. Without time limits
    this never happens, and the game waits for the player.
- **TRN-12** **Pausing and leaving:**
  - The game pauses while no human player is connected. Bots wait too.
  - If a human player is offline, the host can give their seat to a bot. If the host is offline, any other human player
    in the game can do it. The player gets the seat back as soon as they return and ask for it.
  - A player who resigns leaves for good, and a bot plays the seat until the end.
  - VP-13 says when a game ends without a winner.

## 3. The dice

- **DIC-01** `roll_dice` rolls three dice on the server: the Omen die (1–6), the Plain die (1–6) and the Event die,
  whose six faces are equally likely. The Omen die and the Plain die added together give `production_total`.
- **DIC-02** After playing Loaded Fortune (`set_dice`), the player chooses the Omen die and the Plain die, and only
  the Event die is rolled. Any numbers are allowed, even a total of 7.
- **DIC-03** **Raider sail** (`ship`): the Raider fleet advances by 1. At `barbarian_track_length` (7) it attacks
  immediately (BAR-01) and then returns to 0.
- **DIC-04** **A gate** (`science`, `trade` or `politics`): each player may draw the top card of that track's deck,
  depending on their level on the track and the Omen die. A player at level `L` draws if `L` is at least 1 and the
  Omen die shows `L + 1` or less:

| Level | 0 | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| Omen die | never | 1–2 | 1–3 | 1–4 | 1–5 | 1–6 |

- **DIC-05** Players draw in turn order from the active player. If the deck is empty, the player gets nothing.
- **DIC-06** **VP cards** (`vp_science`, `vp_politics`) are shown to everyone as soon as they are drawn, in any
  player's turn. They give 1 VP, do not count as cards in hand and cannot be stolen. For any other card, everyone sees
  who drew from which deck, but only that player sees the card.
- **DIC-07** **Limit of 4 progress cards**, not counting VP cards:
  - A player who goes over the limit in someone else's turn discards down to 4 immediately, choosing which cards to
    lose.
  - The active player has until the end of their turn (TRN-06).
  - Discarded cards go face down under their own deck. The other players do not see which cards they were.
- **DIC-08** A progress card can be played in the turn it was drawn (PC-04).

## 4. Production

These rules apply when the total is not 7.

- **PRD-01** Every land Tile whose Number marker matches `production_total` produces, unless the Bandit is on it. It
  produces for all players, not only the active one.
- **PRD-02** A Village next to a producing Tile gets 1 of the Tile's resource. From a Gold Field, the owner chooses
  which (SEA-15).
- **PRD-03** A City next to a producing Tile, with or without a Capital, gets:

| Terrain | A City gets |
|---|---|
| Clay Pits | 2 Clay |
| Farmland | 2 Grain |
| Woodland | 1 Timber and 1 Parchment |
| Meadow | 1 Fleece and 1 Silk |
| Highlands | 1 Iron and 1 Coin |
| Gold Field | 2 resources of the owner's choice (SEA-15) |
| Wasteland, sea | nothing |

- **PRD-04** A building collects from every producing Tile it touches, and a Tile produces for every building around
  it.
- **PRD-05** A laid-down City (BAR-12) produces like a Village.
- **PRD-06** The engine first works out what everyone should get, then applies the bank's limits.
- **PRD-07** **When the bank runs short**, each card type is handled on its own, resources and commodities alike:
  - If there are enough cards for everyone, everyone is paid.
  - If there are not enough and only one player should get that type, they get what is left.
  - If there are not enough and several players should get that type, nobody gets any.
- **PRD-08** **Scholarship level 3:** a player at Scholarship level 3 or higher who got no cards from production may
  take 1 resource of their choice from the bank. The reason does not matter: the Bandit or a short bank count too.
  This never happens on a 7. The pending decision is `choose_free_resource`, and it can be declined. If the bank is
  short, players choose one after another, as for Gold Fields (SEA-15).
- **PRD-09** Choices from Gold Fields come before PRD-08, so a player who gets something from a Gold Field did get
  cards.
- **PRD-10** Everyone can see what each player got.

## 5. Rolling a 7

- **ROB-01** On a 7, no Tile produces.
- **ROB-02** **Discards:** a player's hand limit is 7 cards, plus 2 for each Rampart they have on the board. Resources
  and commodities both count. Players over their limit return half of their hand to the bank, rounded down, and choose
  which cards. Everyone can see the discarded cards.
- **ROB-03** Before the first attack, the Bandit is not on the board. Players still discard on a 7, but nobody moves
  the Bandit or steals.
- **ROB-04** After the first attack, once everyone has discarded, the active player must move the Bandit to a
  different land Tile, or move the Corsair instead (SEA-16). The Wasteland and Gold Fields are allowed for the Bandit,
  but Uncharted Tiles are not (SEA-38).
- **ROB-05** **Stealing:** the active player then chooses an opponent who has a building next to the Bandit's new Tile
  and at least 1 card, and takes 1 of their resources or commodities at random.
  - Progress cards cannot be stolen this way.
  - If only one opponent qualifies, the engine picks them. If nobody does, nothing is stolen.
  - A Warden next to the Tile does not make its owner a target.
- **ROB-06** A Tile with the Bandit on it produces nothing (PRD-01).
- **ROB-07** Everyone sees who stole from whom. Only those two players see which card it was.
- **ROB-08** A Warden can also move the Bandit (`chase_robber`, KN-32), and so can the Tax Collector card
  (`robber_tax`). Each has its own rule for stealing.
- **ROB-10** The Bandit enters the board after the first attack, on the map's `robber_entry_hex` (BAR-16).
- **ROB-11** If the map says `robber_entry_hex = "first_desert"` and has several Wastelands, the engine uses the one
  with the lowest `(r, q)`.
