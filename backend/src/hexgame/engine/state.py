"""The complete state of a game. Only the functions in engine/apply/ change it."""

from dataclasses import dataclass, field

from hexgame.engine.words import (
    BuildingKind,
    Cards,
    CardType,
    Controller,
    DecisionKind,
    EventDie,
    HarborType,
    Json,
    Phase,
    PieceKind,
    RouteKind,
    Terrain,
    Track,
)


@dataclass(frozen=True, slots=True)
class RulesConfig:
    """The settings of one game. Those in `FROM_THE_MAP` come from the map."""

    vp_target: int = 15
    barbarian_track_length: int = 7
    barbarian_first_track_length: int | None = None  # only if the first attack has its own
    island_bonus_vp: int = 1
    set_dice_allow_seven: bool = True
    metropolis_requires_free_city_always: bool = True
    allow_futile_card_plays: bool = False
    discovery_reward: bool = True
    max_open_offers_active: int = 3
    max_open_offers_others: int = 2


@dataclass(frozen=True, slots=True)
class SeatInfo:
    controller: Controller = "human"
    difficulty: str | None = None


@dataclass(frozen=True, slots=True)
class Topology:
    """The shape of the map (BRD-06). It never changes, so all copies of a state share it.

    Every list is ordered by index. `*_ids` holds the string IDs, `*_index` finds the index of an ID.
    """

    hex_ids: tuple[str, ...]
    vertex_ids: tuple[str, ...]
    edge_ids: tuple[str, ...]
    hex_index: dict[str, int]
    vertex_index: dict[str, int]
    edge_index: dict[str, int]
    hex_neighbours: tuple[tuple[int, ...], ...]
    hex_vertices: tuple[tuple[int, ...], ...]  # N, NE, SE, S, SW, NW
    hex_edges: tuple[tuple[int, ...], ...]  # NE, E, SE, SW, W, NW
    vertex_hexes: tuple[tuple[int, ...], ...]
    vertex_vertices: tuple[tuple[int, ...], ...]
    vertex_edges: tuple[tuple[int, ...], ...]
    edge_vertices: tuple[tuple[int, int], ...]
    edge_hexes: tuple[tuple[int, ...], ...]
    hex_is_land: tuple[bool, ...]
    vertex_is_land: tuple[bool, ...]
    edge_is_land: tuple[bool, ...]  # a road can be built here
    edge_is_sea: tuple[bool, ...]  # a ship can be built here
    vertex_harbor: tuple[HarborType | None, ...]  # the harbor type at this Crossing, or None (BRD-06)


@dataclass(slots=True)
class Building:
    owner: int
    kind: BuildingKind
    wall: bool = False
    metropolis: Track | None = None
    laid_down: bool = False  # BAR-12: a city piece that counts as a settlement. `kind` is then "settlement"


@dataclass(slots=True)
class Knight:
    id: str
    owner: int
    level: int
    active: bool = False


@dataclass(slots=True)
class RoutePiece:
    owner: int
    kind: RouteKind


@dataclass(slots=True)
class Harbor:
    edge: int
    type: HarborType


@dataclass(slots=True)
class BoardState:
    hex_terrain: list[Terrain]
    hex_number: list[int | None]
    hex_island: list[int | None]  # None at sea
    hex_discovered: list[bool]
    harbors: list[Harbor]
    robber_entry_hex: int
    pirate_entry_hex: int
    home_islands: list[int]
    robber_hex: int | None = None
    pirate_hex: int | None = None
    merchant_hex: int | None = None
    merchant_owner: int | None = None
    buildings: dict[int, Building] = field(default_factory=dict)  # by vertex
    knights: dict[int, Knight] = field(default_factory=dict)  # by vertex
    routes: dict[int, RoutePiece] = field(default_factory=dict)  # by edge


@dataclass(slots=True)
class PlayerState:
    controller: Controller
    difficulty: str | None
    supply: dict[PieceKind, int]
    hand: Cards = field(default_factory=dict)
    progress_hand: list[str] = field(default_factory=list)  # card IDs, oldest first
    vp_cards: list[str] = field(default_factory=list)
    defender_tokens: int = 0
    island_bonuses: list[int] = field(default_factory=list)  # islands, sorted
    levels: dict[Track, int] = field(default_factory=lambda: {"science": 0, "trade": 0, "politics": 0})
    resigned: bool = False


@dataclass(slots=True)
class Dice:
    marked: int
    plain: int
    event: EventDie | None = None  # None between DiceSet and DiceRolled


@dataclass(slots=True)
class TurnState:
    number: int = 0  # 0 during setup
    active: int = 0
    phase: Phase = "SETUP_R1"
    dice: Dice | None = None
    eligible_knights: list[str] = field(default_factory=list)  # KN-20. A knight that acts is taken off the list
    promoted_knights: list[str] = field(default_factory=list)  # KN-12
    built_ships: list[int] = field(default_factory=list)  # edges, SEA-10a
    ship_moved: bool = False  # SEA-12
    rate_boosts: list[CardType] = field(default_factory=list)
    exchange_targets: list[int] = field(default_factory=list)  # seats that commodity_exchange can still ask


@dataclass(slots=True)
class Decision:
    id: str
    batch_id: str
    kind: DecisionKind
    seat: int
    payload: Json
    count: int | None = None  # how many cards, shown to everyone
    answer: Json | None = None


@dataclass(slots=True)
class FlowStep:
    step: str
    data: Json = field(default_factory=dict)


@dataclass(slots=True)
class TradeOffer:
    id: str
    seat: int
    give: Cards
    receive: Cards
    to: list[int]
    replies_to: str | None = None
    accepted: list[int] = field(default_factory=list)
    declined: list[int] = field(default_factory=list)


@dataclass(slots=True)
class LongestRoute:
    holder: int | None
    lengths: list[int]


@dataclass(slots=True)
class Metropolis:
    owner: int
    vertex: int
    permanent: bool


@dataclass(slots=True)
class GameState:
    engine_version: str
    config: RulesConfig
    scenario_id: str
    topo: Topology
    players: list[PlayerState]  # the index is the seat
    board: BoardState
    bank: Cards
    decks: dict[Track, list[str]]  # card IDs, the first one is on top
    cards: dict[str, str]  # card ID to card type, never changes
    turn: TurnState
    longest_route: LongestRoute
    first_seat: int = 0
    barbarian_position: int = 0
    attacks_count: int = 0
    metropolises: dict[Track, Metropolis] = field(default_factory=dict)
    flow: list[FlowStep] = field(default_factory=list)  # the last one runs next
    pending: list[Decision] = field(default_factory=list)  # one batch at a time
    trade_offers: dict[str, TradeOffer] = field(default_factory=dict)
    card_in_play: str | None = None
    displaced_knight: Knight | None = None
    winner: int | None = None
    counters: dict[str, int] = field(default_factory=dict)  # roll, steal, offer, decision, batch, knight:<seat>
    seq: int = 0
