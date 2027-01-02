# Worked examples

Each example describes a position, what the players do, and what has to happen. They were worked out by hand from the rules in `docs/rules/`, not by
the program. `./dev.sh proof PRD-07` runs all examples of one rule, `./dev.sh proof examples` runs all of them.

```yaml
- id: PRD-07 d
  says: Only one player should get Grain. They get what is left.
  given: {turn: {phase: TURN_START}, bank: {grain: 1}, cities: {1: ["c:1:-1:NE"]}}
  do: [{roll: [3, 3, science]}]
  then: {gets: {1: {grain: 1}}, bank: {grain: 0}, events: [ShortageApplied]}
```

`id` is the rule, or the code word of a progress card, and a letter. `also` names more rules that the example shows. Seats are 0 to 3, or up to 5 with `players: 6`.

## Places

- `h:1:-1` is a hex with its `q` and `r`.
- `c:1:-1:NE` is the north-east corner of this hex. Corners: N, NE, SE, S, SW, NW.
- `s:1:-1:E` is its east side. Sides: NE, E, SE, SW, W, NW.
- The IDs of the engine (`v:1:-1:N`, `e:1:-1:W`) work too.

## The board

All examples use the same small board, `practice.json`. Home island (terrain and number):

```text
              0:-2 forest 10    1:-2 forest 2     2:-2 hills 9
       -1:-1 fields 6    0:-1 mountains 9   1:-1 fields 6     2:-1 pasture 11
-2:0 hills 5      -1:0 pasture 3    0:0 pasture 11    1:0 mountains 4   2:0 mountains 5
       -2:1 hills 12     -1:1 desert       0:1 forest 3      1:1 forest 8
              -2:2 fields 4     -1:2 pasture 8    0:2 fields 10
```

- Island 2, uncharted: `4:-2` desert, `4:-1` pasture 5, `5:-2` fields 9. Island 3, uncharted: `-4:1` mountains 10, `-4:2` gold 4.
- Harbors: north-west side of `0:-2` wool, north-east side of `2:-2` any card, east side of `2:0` any card, west side of `-2:1` grain, south-west side of
  `0:2` ore.
- The pirate enters at `3:-2`, the robber at the desert `-1:1`.

## `given`: the position

Everything that is not mentioned is empty or 0. Without `turn`, seat 0 is in the phase ACTION of turn 5.

| Word | Example |
|---|---|
| `players`, `controllers`, `config` | `players: 3`, `controllers: [human, bot, bot, bot]`, `config: {vp_target: 10}` |
| `settlements`, `cities`, `laid_down`, `walls` | `cities: {0: ["c:0:0:N"]}`. A wall needs a city at the same place |
| `roads`, `ships` | `roads: {0: ["s:0:0:NE"]}` |
| `knights` | `knights: {0: {"c:0:0:N": "2 active", "c:0:0:NE": "1"}}`, the number is the level |
| `metropolises` | `metropolises: {trade: {at: "c:0:0:N", permanent: true}}` |
| `hands`, `bank` | `hands: {0: {ore: 2}}`. With `bank: {ore: 1}`, the bank has exactly 1, and the last seat holds the rest |
| `levels`, `laurels`, `island_marks` | `levels: {0: {trade: 3}}`, `laurels: {0: 1}`, `island_marks: {0: [2]}` |
| `progress`, `vp_cards`, `decks`, `empty_decks` | `progress: {0: [set_dice]}`, `decks: {science: [free_wall]}` is the top of the deck |
| `discovered`, `numbers` | `discovered: ["h:4:-1"]`, `numbers: {"h:0:1": 11}` |
| `robber`, `pirate`, `attacks`, `merchant`, `raiders` | `robber: "h:0:0"` also means that there was an attack. `merchant: [0, "h:0:0"]` |
| `longest_route` | `{holder: 1, lengths: [4, 5, 0, 0]}` |
| `turn` | `{phase: TURN_START, active: 1, number: 8, first: 3, not_ready: ["c:0:0:N"], built_ships, ship_moved, rate_boosts}` |

`steals: [2]` prepares which card is taken: number 2 of the hand, in the order brick, lumber, wool, grain, ore, paper, cloth, coin, counted from 0.

## `do`: the steps

- `roll: [3, 4, ship]`: the active player rolls. Omen die, Plain die, Event die.
- `play: {card: free_wall, vertex: "c:0:0:N"}`: plays a card with these parameters.
- `{seat: 1, answer: {seat: 2}}`: answers the first open decision of seat 1.
- Every other word is a command: `{seat: 1, build_road: {edge: "s:0:0:NE"}}`. Without `seat`, the active player does it.

## `then`: the result

If `gets`, `asks` or `refused` is missing, it means "nobody", "no open decision" and "not refused".

| Word | Meaning |
|---|---|
| `refused` | The last step is refused because of this rule, or with this error code if no rule is given |
| `gets` | How the hands changed from the beginning to the end: `{0: {ore: -3}}` |
| `asks` | All open decisions: `[{seat: 1, kind: discard_cards, count: 4}]` |
| `events`, `never` | These events happened in this order, with others between them. These did not happen |
| `sees` | What a seat learns about the first event of a kind |
| `at` | `settlement 0`, `city 0 wall trade`, `laid_down 1`, `knight 0 level 2 active`, `road 0`, `ship 1`, `empty`, `pasture 5`, `hidden` |
| `legal` | Parts of the legal actions of a seat: `{0: {knights.move: {}}}` |
| `bank`, `vp`, `levels`, `supply`, `progress`, `vp_cards`, `deck_ends`, `laurels`, `island_marks`, `phase`, `active`, `turn`, `winner`, `raiders`, `attacks`, `robber`, `pirate`, `merchant`, `longest_route`, `offers`, `rates`, `controllers` | The value at the end |
