# City improvements, Wardens and the Raider fleet

This file defines exactly how the game engine handles city improvements, Capitals, Ramparts, Wardens and attacks by
the Raider fleet. It is written for developers.

- Every rule has a fixed ID, such as `KN-12`. Code comments and test names use it. IDs are never reused or renumbered,
  so the numbering has gaps.
- The text uses the names players see. Words in `code style` are the ones used in the code.
- [Ships and islands](06-ships-and-islands.md) has the rules for the sea.

| Name in the game | In the code |
|---|---|
| Warden: Militia, Veteran, Champion | `knight`, level 1, 2, 3 |
| Raider fleet | `barbarians` |
| Capital | `metropolis` |
| Rampart | `city_wall` |
| Village | `settlement` |
| Bandit | `robber` |
| Ship, Corsair | `ship`, `pirate` |
| Hero's Laurel | `defender_token` |
| Great Road | `longest_route` |
| Scholarship, Commerce, Statecraft | `science`, `trade`, `politics` |
| Parchment, Silk, Coin | `paper`, `cloth`, `coin` |
| Clay, Fleece, Grain, Iron | `brick`, `wool`, `grain`, `ore` |
| Tile, Crossing | `hex`, `vertex` |

## 1. City improvements

- **CIT-01** There are three improvement tracks. Each one is paid for with its own commodity and unlocks an ability at
  level 3:

| Track | Paid with | Ability at level 3 |
|---|---|---|
| Scholarship | Parchment | **CIT-10**: when a production roll other than 7 gives the player no cards, they may take 1 resource of their choice (PRD-08). |
| Commerce | Silk | **CIT-11**: the player may trade 2 identical commodities to the bank for 1 card of any other type (TRD-20). |
| Statecraft | Coin | **CIT-12**: the player may promote Veterans to Champions (KN-12). |

- **CIT-02** All players start at level 0 on every track. Level 5 is the maximum.
- **CIT-03** Reaching level `k` from level `k−1` costs `k` of the track's commodity. Levels are bought in order. A
  player may buy any number of levels in one turn, on any tracks, as long as they can pay.
- **CIT-04** A player needs **at least one City** on the board to buy an improvement. A City with a Capital counts. A
  laid-down City (BAR-12) does not, because it is treated as a Village.
- **CIT-05** A player who loses their last City keeps their levels and abilities, and still draws progress cards
  (DIC-04). They cannot buy more levels until they have a City again.
- **CIT-06** A level-3 ability is never lost once reached.
- **CIT-07** Track levels are visible to everyone.

## 2. Capitals

- **MET-01** Each track has one Capital, worth **2 VP** on top of the City it stands on (VP-01).
- **MET-02** Whoever gets to **level 4** first receives that track's Capital, but can still lose it.
- **MET-03** Whoever gets to **level 5** first receives that track's Capital for good. If another player was holding
  it at level 4, it moves to the level-5 player.
- **MET-04** The player who gains a Capital puts it on one of their Cities that does not have one. A player can hold
  several, each on a different City.
- **MET-05** To buy **level 4 or level 5** on any track, a player needs a City without a Capital.
  - This applies even if the purchase would not give them a Capital.
  - There is one exception: a player who holds the track's Capital at level 4 does not need another City to buy level 5.
    The Capital stays on the same City.
- **MET-06** After a player has reached level 5, that track's Capital never moves again. Other players may still buy
  levels 4 and 5 to draw progress cards more often, as long as they meet MET-05.
- **MET-07** A City with a Capital cannot be pillaged (BAR-09), but it does add to raider strength (BAR-03).
- **MET-08** A City with a Capital produces like any other City and may have a Rampart.
- **MET-09** The player who gains the Capital chooses the City. The improvement command carries the choice as
  `metropolis_vertex`, which is required if and only if the purchase gives a Capital.

## 3. Ramparts

- **WAL-01** A Rampart costs 2 Clay and is built under one of the player's own Cities, with or without a Capital. It
  cannot be built under a Village.
- **WAL-02** A City can have one Rampart. A player can have at most **3** Ramparts on the board.
- **WAL-03** Each Rampart raises its owner's hand limit by 2 when a 7 is rolled (ROB-02).
- **WAL-04** If a City with a Rampart is pillaged (BAR-10), the Rampart returns to its owner's supply and can be built
  again.
- **WAL-05** Ramparts do not help against the Raider fleet.

## 4. Wardens

### 4.1 Pieces and states

- **KN-01** Each player has 6 Wardens: 2 Militia (level 1), 2 Veterans (level 2) and 2 Champions (level 3). A Warden's
  strength equals its level.
- **KN-02** A Warden on the board is either **active** or **inactive**, and the UI shows the difference.
- **KN-03** A Warden is not a building. It gives no VP and no production, and the distance rule ignores it. It can
  block roads, Villages and routes (§4.4).

### 4.2 Recruit, promote, activate

- **KN-10** **Recruit:** the player pays 1 Fleece and 1 Iron and places a Militia from their supply. It starts
  inactive. The Crossing must be empty and touch one of the player's roads or ships. The distance rule does not apply.
- **KN-11** Only Militia can be recruited. A player with both Militia on the board has to promote one before
  recruiting again.
- **KN-12** **Promote:** the player pays 1 Fleece and 1 Iron and replaces one of their Wardens with one a level
  higher. The new Warden stands on the same Crossing and is active or inactive as before. The old piece returns to
  supply.
  - The player needs a Warden of the higher level in their supply.
  - Promoting a Veteran to a Champion requires Statecraft level 3 or higher (CIT-12).
  - Each Warden can be promoted **once per turn**. A promotion from the Forge Masters card (`free_promotions`) counts.
  - A Warden can be promoted in the turn it was recruited.
- **KN-13** **Activate:** the player pays 1 Grain and makes one of their inactive Wardens active. This is allowed in
  the turn the Warden was recruited.
- **KN-14** A promoted Warden is still the same Warden. If it could act this turn (KN-20) before the promotion, it
  still can.

### 4.3 Warden actions

- **KN-20** A Warden can act only if it was already active when its owner's Action phase began (TRN-05). A Warden that
  becomes active later in the phase has to wait for a later turn. That includes Wardens activated by the Rallying Cry
  card (`activate_all_knights`) and Wardens placed by the Turncoat card (`defect_knight`).
- **KN-21** Acting makes the Warden inactive. Its owner may pay to activate it again in the same turn, but it cannot
  act a second time that turn.
- **KN-22** The actions are **move** (KN-30), **displace** (KN-31), **chase the Bandit** (KN-32) and **chase the
  Corsair** (SEA-17).
- **KN-23** **Travel:** a Warden travels along its owner's roads and ships, from Crossing to Crossing.
  - It can change between a road and a ship only at a Crossing with its owner's building (SEA-07).
  - It can pass Crossings that are empty or hold its owner's pieces.
  - It cannot pass a Crossing that holds an opponent's building or Warden.
  - It has to end on a different Crossing from the one it started on.

The Crossings a Warden can reach, before checking what stands on them:

```python
def reachable_vertices(player, start) -> set[int]:
    # Arriving by road and arriving by ship can allow different next steps, so track both.
    seen, frontier = set(), [(start, None)]
    while frontier:
        v, arrived_by = frontier.pop()
        for edge in routes_at(player, v):  # the player's roads and ships at this vertex
            if arrived_by and kind(edge) != arrived_by and not own_building(player, v):
                continue  # a road and a ship need a building between them
            step = (other_end(edge, v), kind(edge))
            if step in seen:
                continue
            seen.add(step)
            if not occupied_by_opponent(player, step[0]):
                frontier.append(step)  # the knight can continue through this vertex
    return {v for v, _ in seen} - {start}
```

- **KN-30** **Move:** the Warden goes to an **empty** Crossing it can reach, and becomes inactive.
- **KN-31** **Displace:** the Warden goes to a Crossing it can reach that holds an opponent's Warden of **lower
  strength**, and becomes inactive. The opponent's Warden has to leave (KN-33). Equal strength is not enough.
- **KN-32** **Chase the Bandit:** a Warden on one of the 6 Crossings of the Bandit's Tile sends the Bandit to another
  land Tile. The player then steals as usual (ROB-04, ROB-05). The Warden stays where it is and becomes inactive. This
  is possible only once the Bandit is on the board (BAR-16).
- **KN-33** **Displaced Warden:** the owner of the displaced Warden moves it to an empty Crossing of their choice,
  travelling as in KN-23 along **their own** roads and ships. The pending decision is `relocate_displaced_knight`. The
  Warden stays active or inactive as it was. If it has nowhere to go, it returns to its owner's supply.
- **KN-34** A Warden cannot end on a Crossing that holds a building, not even its owner's.

### 4.4 What Wardens block

- **KN-40** A road or ship cannot be connected through a Crossing that holds an opponent's Warden (BLD-12, SEA-06).
- **KN-41** A Village cannot be built on a Crossing that holds a Warden, whoever owns it (BLD-11a).
- **KN-42** An opponent's Warden breaks a route when the Great Road is counted (LR-02).

## 5. The Raider fleet

### 5.1 The track

- **BAR-01** The Raider fleet starts at position 0 and advances by 1 each time the event die shows Raiders
  (`ship`, DIC-03). When it reaches `barbarian_track_length` (7), the attack happens immediately, **before**
  production. A map can give the **first** attack a longer way, `barbarian_first_track_length`. On The Long Shore it is 10,
  so that 5 or 6 players get about as many turns before it as 4 players do.
- **BAR-02** An attack can happen on anyone's roll and always involves all players.

### 5.2 The attack

- **BAR-03** **Raider strength** is the number of Cities on the board, of all players together. Cities with a Capital
  count. Laid-down Cities (BAR-12) do not.
- **BAR-04** Each player's **contribution** is the total strength of their active Wardens. **Defender strength** is
  the sum of all contributions.
- **BAR-05** The raiders win if their strength is **higher** than the defenders'. On a tie, the defenders win.

**If the raiders win:**

- **BAR-08** Only players with at least one City without a Capital can be pillaged.
- **BAR-09** Among those players, whoever has the lowest contribution loses one City. If several are tied for lowest,
  each of them loses one. The loser chooses which City, and Cities with a Capital cannot be chosen. The pending
  decision is `choose_pillaged_city`. Several players may decide at the same time, and the results apply in turn order
  from the active player. If nobody can be pillaged, nothing happens.
- **BAR-10** A pillaged City becomes a Village. The City piece and any Rampart return to supply (WAL-04), and a
  Village piece from supply takes its place.
- **BAR-12** **Laid-down City:** if the owner has no Village piece left, the City piece stays and is treated as a
  Village in every way: 1 VP, Village production, no Rampart and no raider strength. The owner must upgrade it before
  any other Village (BLD-13). That costs the normal City price and returns no Village piece.

**If the defenders win:**

- **BAR-13** The player with the highest contribution gets 1 Hero's Laurel, worth 1 VP. If the highest contribution is
  0, there is no reward.
- **BAR-14** If several players tie for the highest contribution, nobody gets a Hero's Laurel. Instead, each of them
  chooses a progress deck and draws its top card, in turn order from the active player. The pending decision is
  `choose_progress_deck`. An empty deck cannot be chosen, and if all decks are empty there is no draw. DIC-06 and
  DIC-07 apply to the drawn cards.

**After every attack:**

- **BAR-15** The Raider fleet returns to position 0 and **every Warden on the board becomes inactive**.
- **BAR-16** After the **first** attack, the Bandit enters the board on `robber_entry_hex` and the Corsair on
  `pirate_entry_hex` (SEA-18). Until then they are not in play.
- **BAR-17** The result is public: raider strength, every contribution, who won, which Cities were pillaged and who
  was rewarded. The engine sends it as one `BarbarianAttackResolved` event.
  Before anybody chooses a City (BAR-09) or a deck (BAR-14), it announces both strengths, who won, who loses a City
  and who is rewarded (`BarbarianAttackStarted`).
- **BAR-18** Pillaging does not break routes, because the Crossing still holds a building of the same owner. VP are
  recalculated.
- **BAR-19** The engine checks for a winner after the attack (VP-10), since the attack can change the active player's
  VP.

```python
def resolve_barbarian_attack(state):
    barbarian_strength = count_cities(state)  # includes cities with a metropolis
    contribution = {
        p: sum(k.level for k in knights(state, p) if k.active) for p in state.players
    }

    if barbarian_strength > sum(contribution.values()):
        at_risk = [p for p in turn_order_from_active(state) if cities_without_metropolis(state, p)]
        lowest = min((contribution[p] for p in at_risk), default=None)
        for p in at_risk:
            if contribution[p] == lowest:
                request(p, "choose_pillaged_city", options=cities_without_metropolis(state, p))
    else:
        highest = max(contribution.values())
        top = [p for p in turn_order_from_active(state) if contribution[p] == highest]
        if highest > 0 and len(top) == 1:
            grant_defender_token(top[0])
        elif highest > 0:
            for p in top:
                request(p, "choose_progress_deck")

    # Once all decisions are resolved:
    state.barbarian_position = 0
    deactivate_all_knights(state)
    state.attacks_count += 1
    if state.attacks_count == 1:
        place_robber(state, state.scenario.robber_entry_hex)
        place_pirate(state, state.scenario.pirate_entry_hex)
```
