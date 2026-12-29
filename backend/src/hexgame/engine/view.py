"""What one player sees. The server sends exactly this to the browser and to the bots.

All places are string IDs. The browser gets its TypeScript types from here.
"""

from typing import Any, TypedDict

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


class DiceView(TypedDict):
    marked: int
    plain: int
    event: EventDie | None


class MetaView(TypedDict):
    scenario_id: str
    seq: int
    phase: Phase
    active: int
    turn: int
    dice: DiceView | None
    winner: int | None
    vp_target: int


class HexView(TypedDict):
    id: str
    terrain: Terrain | None  # None while the hex is uncharted
    number: int | None
    island: int | None  # None at sea


class HarborView(TypedDict):
    edge: str
    type: HarborType


class MerchantView(TypedDict):
    hex: str
    owner: int


class BuildingView(TypedDict):
    vertex: str
    owner: int
    kind: BuildingKind
    wall: bool
    metropolis: Track | None
    laid_down: bool


class KnightView(TypedDict):
    id: str
    vertex: str
    owner: int
    level: int
    active: bool
    can_act: bool


class RouteView(TypedDict):
    edge: str
    owner: int
    kind: RouteKind


class BoardView(TypedDict):
    hexes: list[HexView]  # in the order of the engine, without gaps
    harbors: list[HarborView]
    robber: str | None
    pirate: str | None
    merchant: MerchantView | None
    buildings: list[BuildingView]
    knights: list[KnightView]
    routes: list[RouteView]


class PlayerPublic(TypedDict):
    seat: int
    controller: Controller
    difficulty: str | None
    resigned: bool
    vp: int
    vp_parts: dict[str, int]
    hand_count: int
    hand_limit: int
    progress_count: int
    vp_cards: list[str]  # code words
    defender_tokens: int
    island_bonuses: list[int]
    levels: dict[Track, int]
    supply: dict[PieceKind, int]
    harbors: list[HarborType]
    route_length: int
    knights_active: int  # the sum of the levels
    knights_total: int


class ProgressCardView(TypedDict):
    card_id: str
    card_type: str


class MeView(TypedDict):
    seat: int
    hand: Cards
    progress: list[ProgressCardView]


class PendingView(TypedDict):
    id: str
    kind: DecisionKind
    seat: int
    count: int | None


class OfferView(TypedDict):
    id: str
    seat: int
    give: Cards
    receive: Cards
    to: list[int]
    replies_to: str | None
    accepted: list[int]
    declined: list[int]


class BarbariansView(TypedDict):
    position: int
    length: int
    strength: int
    defence: int
    attacks: int


class BankView(TypedDict):
    cards: Cards
    decks: dict[Track, int]


class LongestRouteView(TypedDict):
    holder: int | None
    lengths: list[int]


class MetropolisView(TypedDict):
    owner: int
    vertex: str
    permanent: bool


class PlacesByEdge(TypedDict):
    affordable: bool
    edges: list[str]


class PlacesByVertex(TypedDict):
    affordable: bool
    vertices: list[str]


class BuildActions(TypedDict):
    road: PlacesByEdge
    ship: PlacesByEdge
    settlement: PlacesByVertex
    city: PlacesByVertex
    city_wall: PlacesByVertex


class ImproveAction(TypedDict):
    next_level: int | None
    cost: int
    allowed: bool
    problem: str | None
    affordable: bool
    gives_metropolis: bool
    metropolis_vertices: list[str]


class KnightActions(TypedDict):
    recruit: PlacesByVertex
    promote: PlacesByVertex
    activate: PlacesByVertex
    move: dict[str, list[str]]
    displace: dict[str, list[str]]
    chase_robber: list[str]
    chase_pirate: list[str]
    robber_hexes: list[str]
    pirate_hexes: list[str]


class SetupActions(TypedDict, total=False):
    vertices: list[str]
    edges: dict[RouteKind, list[str]]


class PlayableCard(TypedDict):
    card_id: str
    card_type: str
    param_options: dict[str, Any]


class TradeActions(TypedDict):
    can_propose: bool
    max_open_offers_reached: bool


class OpenDecision(TypedDict):
    id: str
    kind: DecisionKind
    payload: Json


class LegalBase(TypedDict):
    decisions: list[OpenDecision]
    can_roll: bool
    can_end_turn: bool
    end_turn_blockers: list[str]
    setup: SetupActions | None
    playable_cards: list[PlayableCard]
    discardable_progress_cards: list[str]
    trade: TradeActions | None


class LegalActions(LegalBase, total=False):
    """The entries below are there only for the active player in the phase ACTION."""

    build: BuildActions
    move_ship: dict[str, list[str]]
    improve: dict[Track, ImproveAction]
    knights: KnightActions
    bank_rates: dict[CardType, int]
    exchange_targets: list[int]


class View(TypedDict):
    meta: MetaView
    board: BoardView
    players: list[PlayerPublic]
    me: MeView
    pending: list[PendingView]  # open decisions of all players, without what they contain
    offers: list[OfferView]
    barbarians: BarbariansView
    bank: BankView
    longest_route: LongestRouteView
    metropolises: dict[Track, MetropolisView | None]
    legal: LegalActions


class ShapeHex(TypedDict):
    id: str
    q: int
    r: int
    sea: bool
    vertices: list[str]  # N, NE, SE, S, SW, NW
    edges: list[str]  # NE, E, SE, SW, W, NW


class ShapeEdge(TypedDict):
    id: str
    vertices: list[str]


class MapShape(TypedDict):
    """The parts of the map that never change. The browser gets it once."""

    hexes: list[ShapeHex]
    edges: list[ShapeEdge]


class SeenEvent(TypedDict):
    seq: int
    type: str
    payload: Json
