# Progress cards

This file defines what every progress card does. It is written for developers.

- Every general rule has a fixed ID, such as `PC-05`. For the cards themselves, code comments and test names use the
  card's code word, such as `set_dice`.
- The text uses the names players see. Words in `code style` are the ones used in the code.
- [Ships and islands](06-ships-and-islands.md) has the rules for the sea.

| Name in the game | In the code |
|---|---|
| Tile, Crossing, Path | `hex`, `vertex`, `edge` |
| Number marker | `number_token` |
| Village | `settlement` |
| Rampart | `city_wall` |
| Warden: Militia, Veteran, Champion | `knight`, level 1, 2, 3 |
| Capital | `metropolis` |
| Bandit, Trader | `robber`, `merchant` |
| Ship, Corsair, Gold Field | `ship`, `pirate`, `gold` |
| Great Road | `longest_route` |
| Omen die, Plain die, Event die | `marked_die`, `plain_die`, `event_die` |
| Scholarship, Commerce, Statecraft | `science`, `trade`, `politics` |
| Farmland, Highlands, Wasteland | `fields`, `mountains`, `desert` |
| Grain, Iron | `grain`, `ore` |

## 1. General rules

- **PC-01** There are three decks of 18 cards: Scholarship, Commerce and Statecraft. The headings below give the
  number of copies of each card. Every copy has its own ID, such as `pc_science_07`, and a `type`, such as `set_dice`.
- **PC-02** Players draw cards when the Event die shows a track (DIC-04) and when they tie as the best defender
  (BAR-14).
- **PC-03** A player can play as many progress cards as they like in their own Action phase, as long as no decision is
  pending. There are two exceptions:
  - Loaded Fortune (`set_dice`) is played before the roll.
  - VP cards are shown as soon as they are drawn (DIC-06) and are never played.
- **PC-04** A card can be played in the turn it was drawn.
- **PC-05** A played card goes face down under its own deck, even if it had no effect. To prevent wasted cards, the
  engine rejects a card when the player could already know that it cannot do anything. "Playable when" below gives the
  condition for each card. When it asks whether an opponent has cards, it means resources and commodities, unless it
  says progress card. Apart from these conditions, a card whose result depends on hidden cards can always be played.
- **PC-06** A player can hold 4 progress cards, not counting VP cards (DIC-07).
- **PC-07** Everyone can see which card was played and what was chosen, unless the card says otherwise. Everyone can
  also see how many progress cards each player holds, but not which ones.
- **PC-08** The command is `play_progress_card {card_id, params}`. If a card leads to pending decisions, it goes under
  its deck only after all of them are answered.
- **PC-09** Card data (deck, count, timing, parameters and translation keys) is in `engine/data/progress_cards.json`.
  The code for each card is in `engine/rules/progress_cards/<type>.py`.

## 2. Scholarship deck

### Loaded Fortune: `set_dice` (2)

- **Playable when:** it is the player's turn and they have not rolled yet (`TURN_START`).
- **Parameters:** `marked_die` and `plain_die`, each 1–6.
- **Effect:** the player chooses what the Omen die and the Plain die show. Only the Event die is rolled, and the turn
  goes on as usual (DIC-02).
- **Notes:** a total of 7 is allowed. The chosen Omen die also decides who draws progress cards.

### Master Builder: `discount_improvement` (2)

- **Playable when:** the player has a City (CIT-04), is below level 5 on the track, can pay the lower price, and meets
  MET-05.
- **Parameters:** `track`, and `metropolis_vertex` if the purchase gives a Capital.
- **Effect:** the player buys the next level on the track for 1 commodity less, so level 1 is free.
- **Notes:** only one of these cards can be used for each level.

### Stonemasons: `free_wall` (1)

- **Playable when:** the player has a City without a Rampart, and a Rampart in their supply.
- **Parameters:** `vertex`, the City.
- **Effect:** the player builds a Rampart under that City for free.

### Surveyor's Map: `swap_numbers` (2)

- **Playable when:** at least two Tiles have Number markers that can be swapped.
- **Parameters:** `hex_a` and `hex_b`.
- **Effect:** the Number markers of the two Tiles change places. Markers with 2, 6, 8 or 12 cannot be swapped.
- **Notes:** the Tiles can be anywhere on the board. If the Bandit is on one of them, it stays there. Gold Fields can
  be chosen, but Uncharted Tiles cannot (SEA-38).

### Bountiful Harvest: `grain_harvest` (2)

- **Playable when:** at least one of the player's buildings is next to a Farmland Tile,
  and the bank has Grain.
- **Effect:** the player gets 2 Grain for each Farmland Tile next to their buildings, as far as the bank has them.
  Each Tile counts once, even with several of the player's buildings around it.
- **Notes:** a Tile with the Bandit on it counts too.

### Civic Charter: `cheap_city` (2)

- **Playable when:** the player has a Village they may upgrade (BLD-13) and a City in their supply, and can pay.
- **Parameters:** `vertex`, the Village.
- **Effect:** the player upgrades the Village to a City for 1 Grain and 2 Iron.
- **Notes:** each card covers one upgrade.

### Deep Veins: `ore_harvest` (2)

- **Playable when:** at least one of the player's buildings is next to a Highlands Tile,
  and the bank has Iron.
- **Effect:** the player gets 2 Iron for each Highlands Tile next to their buildings, as far as the bank has them.
  Each Tile counts once.
- **Notes:** a Tile with the Bandit on it counts too.

### Great Treatise: `vp_science` (1)

- **VP card:** it is shown as soon as it is drawn and gives 1 VP (DIC-06). It is never held, stolen or discarded.

### Pathfinders: `free_roads` (2)

- **Playable when:** the player has a road or ship in their supply and somewhere to build it.
- **Effect:** the player builds up to 2 roads or ships for free, in any mix, following BLD-12 and SEA-06.
- **Decision:** `place_free_route {remaining: 2}`. The player places them one at a time and can stop early.

### Forge Masters: `free_promotions` (2)

- **Playable when:** the player has at least one Warden that can be promoted.
- **Parameters:** `knights`, a list of 1 or 2 Crossings.
- **Effect:** the player promotes 1 or 2 of their Wardens by one level each, for free.
- **Notes:** all other limits in KN-12 apply: the piece must be in supply, Champions need Statecraft level 3, and each
  Warden can be promoted once per turn.

## 3. Commerce deck

### Barter Fleet: `commodity_exchange` (2)

- **Playable when:** the player has at least 1 resource, and an opponent has at least 1 card.
- **Effect:** until the end of the turn, the player can make one offer to each opponent with `commodity_exchange_offer
  {target, resource}`. The player gives 1 resource of their choice, and the opponent must give back 1 commodity of the
  opponent's choice.
- **Decision:** `give_commodity`, for the opponent.
- **Notes:** an opponent without commodities returns the resource. That still uses up the offer to them.
- **Visibility:** only the two players see which cards changed hands. Everyone sees that the offer was made and
  whether the opponent had no commodities.

### Levy: `take_from_leader` (2)

- **Playable when:** an opponent has more VP than the player and at least 1 card.
- **Parameters:** `target`, that opponent.
- **Effect:** the player looks at the opponent's resources and commodities and takes 2 cards of their choice. If the
  opponent has only 1, the player takes that.
- **Decision:** `pick_cards_from_hand`.
- **Visibility:** only the two players see which cards were taken, and only the player sees the opponent's hand.

### Trader: `place_merchant` (6)

- **Playable when:** there is a Tile where the player may put the Trader (TRD-31).
- **Parameters:** `hex`.
- **Effect:** the player takes the Trader and its VP, and puts it on the Tile (TRD-30 to TRD-33).

### Trade Winds: `trade_rate_boost` (2)

- **Playable when:** always.
- **Parameters:** `card_type`, any resource or commodity.
- **Effect:** until the end of the turn, the player can give that card type to the bank at 2:1 as often as they like
  (TRD-20).
- **Notes:** a player can use several of these cards in one turn for different types.

### Corner the Market: `take_resource_type` (4)

- **Playable when:** an opponent has at least 1 card, of any type.
- **Parameters:** `resource`.
- **Effect:** every opponent gives the player 2 cards of that resource, or 1 if they have only 1.
- **Visibility:** everyone sees how many cards each opponent gave.

### Guild Embargo: `take_commodity_type` (2)

- **Playable when:** an opponent has at least 1 card, of any type.
- **Parameters:** `commodity`.
- **Effect:** every opponent who has that commodity gives the player 1 of it.
- **Visibility:** everyone sees who gave a card.

## 4. Statecraft deck

### Border Treaty: `remove_route` (2)

- **Playable when:** there is an open road or ship on the board.
- **Parameters:** `edge`, the place of an open road or ship. It can belong to any player, including the one playing
  the card.
- **Open:** a road or ship is open if at least one of its ends is loose. An end is loose when the owner has no
  building, no Warden and no other road or ship there. Other players' pieces do not matter.
- **Effect:** the piece returns to its owner's supply. A player who removes their own piece can build 1 of the same
  kind for free straight away (SEA-28). The Great Road is recalculated (LR-06).
- **Decision:** `place_free_route {remaining: 1, kind}`, only after removing an own piece. It can be declined.

### Spy Ring: `steal_progress_card` (3)

- **Playable when:** an opponent holds at least 1 progress card.
- **Parameters:** `target`, that opponent.
- **Effect:** the player looks at the opponent's progress cards and may take 1. VP cards are not in hand, so they are
  safe.
- **Decision:** `pick_progress_card`. It can be declined.
- **Visibility:** only the two players see which card was taken. Everyone sees whether one was taken.

### Rallying Cry: `activate_all_knights` (2)

- **Playable when:** the player has at least one inactive Warden.
- **Effect:** all of the player's inactive Wardens become active for free.
- **Notes:** these Wardens cannot act this turn (KN-20).

### Conspiracy: `force_displace` (2)

- **Playable when:** an opponent's Warden stands on a Crossing that touches one of the player's roads or ships.
- **Parameters:** `vertex`, that Crossing.
- **Effect:** the Warden has to leave, whatever its level. Its owner moves it as in KN-33, or takes it back if it has
  nowhere to go. The Crossing stays empty.
- **Notes:** the player does not need a Warden of their own.

### Tax Collector: `robber_tax` (2)

- **Playable when:** the Bandit is on the board, so after the first attack.
- **Parameters:** `hex`, a different land Tile from the one the Bandit is on, and not an Uncharted Tile (SEA-38).
- **Effect:** the player moves the Bandit there and takes 1 random resource or commodity from each opponent who has a
  building next to that Tile. Each opponent loses at most 1 card.
- **Visibility:** everyone sees who lost a card. Only that opponent and the player see which card it was (ROB-07).
- **Notes:** this card never moves the Corsair.

### Charter of Rights: `vp_politics` (1)

- **VP card:** it is shown as soon as it is drawn and gives 1 VP (DIC-06). It is never held, stolen or discarded.

### Turncoat: `defect_knight` (2)

- **Playable when:** an opponent has a Warden on the board.
- **Parameters:** `target`, that opponent.
- **Effect:**
  1. The opponent chooses one of their Wardens, and it returns to their supply. This happens even if the player cannot
     place one.
  2. The player may place one of their own Wardens from their supply for free. Its level can be the same as the
     removed Warden's or lower. It goes where a recruited Warden could go (KN-10), and it is active or inactive as the
     removed one was.
- **Decisions:** `choose_knight_to_remove` for the opponent, then `place_defected_knight` for the player, which can be
  declined.
- **Notes:** the player can place a Champion this way without Statecraft level 3. The new Warden cannot act this turn
  (KN-20).

### Royal Feast: `leader_gifts` (2)

- **Playable when:** an opponent has more VP than the player and at least 1 card.
- **Effect:** every opponent with more VP than the player gives them 2 resources or commodities, choosing which. An
  opponent with fewer than 2 gives what they have.
- **Decision:** `give_cards`, for those opponents at the same time (TRN-10).
- **Visibility:** only the giver and the player see which cards were given.

### Unrest: `leaders_discard` (2)

- **Playable when:** an opponent has as many VP as the player, or more, and at least 2 cards.
- **Effect:** every opponent with as many VP as the player, or more, returns half of their resources and
  commodities to the bank, rounded down, choosing which.
- **Decision:** `discard_cards`, for those opponents at the same time (TRN-10).
- **Visibility:** everyone sees the discarded cards.
