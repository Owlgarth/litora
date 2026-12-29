"""Everything that can happen in a game. Only events change the state.

Each event knows who may see it:
- `seen_by()` returns None if everybody sees the whole event, otherwise the seats that do.
- `public()` returns what all others see, or None if they do not even learn that something happened.
"""

from dataclasses import dataclass, field, fields
from typing import ClassVar, Literal

from hexgame.engine.words import (
    Cards,
    CardType,
    Controller,
    DecisionKind,
    EventDie,
    Json,
    Phase,
    PieceKind,
    RouteKind,
    Terrain,
    Track,
)

# Only the two players see which cards change hands ("Visibility" in the texts of the cards)
PRIVATE_TRANSFERS = ("take_from_leader", "leader_gifts")


@dataclass(frozen=True, slots=True)
class Event:
    type: ClassVar[str]

    def to_dict(self) -> Json:
        return {entry.name: getattr(self, entry.name) for entry in fields(self)}

    def seen_by(self) -> tuple[int, ...] | None:
        return None

    def public(self) -> Json | None:
        return self.to_dict()


# --- Start and turns ---


@dataclass(frozen=True, slots=True)
class GameCreated(Event):
    type: ClassVar[str] = "GameCreated"
    config: Json
    scenario_id: str
    seats: list[Json]


@dataclass(frozen=True, slots=True)
class BoardGenerated(Event):
    type: ClassVar[str] = "BoardGenerated"
    hexes: list[Json]
    harbors: list[dict[str, str]]

    def seen_by(self) -> tuple[int, ...]:
        return ()

    def public(self) -> Json:
        hidden = {"terrain": None, "number": None}
        return {
            "hexes": [entry if entry["discovered"] else entry | hidden for entry in self.hexes],
            "harbors": self.harbors,
        }


@dataclass(frozen=True, slots=True)
class DecksShuffled(Event):
    type: ClassVar[str] = "DecksShuffled"
    decks: dict[Track, list[str]]

    def seen_by(self) -> tuple[int, ...]:
        return ()

    def public(self) -> Json:
        return {"counts": {track: len(deck) for track, deck in self.decks.items()}}


@dataclass(frozen=True, slots=True)
class SeatOrderSet(Event):
    type: ClassVar[str] = "SeatOrderSet"
    first: int


@dataclass(frozen=True, slots=True)
class PhaseStarted(Event):
    type: ClassVar[str] = "PhaseStarted"
    phase: Phase
    seat: int
    eligible_knights: list[str] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class SetupPiecePlaced(Event):
    type: ClassVar[str] = "SetupPiecePlaced"
    seat: int
    piece: PieceKind
    at: str


@dataclass(frozen=True, slots=True)
class StartingResourcesGranted(Event):
    type: ClassVar[str] = "StartingResourcesGranted"
    seat: int
    cards: Cards


@dataclass(frozen=True, slots=True)
class TurnStarted(Event):
    type: ClassVar[str] = "TurnStarted"
    turn: int
    seat: int


@dataclass(frozen=True, slots=True)
class TurnEnded(Event):
    type: ClassVar[str] = "TurnEnded"
    turn: int
    seat: int


@dataclass(frozen=True, slots=True)
class GameWon(Event):
    type: ClassVar[str] = "GameWon"
    winner: int | None
    reason: Literal["victory", "no_players", "ended_by_host"]
    points: dict[int, int]


# --- Dice, cards and the bank ---


@dataclass(frozen=True, slots=True)
class DiceSet(Event):
    type: ClassVar[str] = "DiceSet"
    seat: int
    marked: int
    plain: int


@dataclass(frozen=True, slots=True)
class DiceRolled(Event):
    type: ClassVar[str] = "DiceRolled"
    seat: int
    marked: int
    plain: int
    event: EventDie
    roll_no: int
    chosen: bool = False


@dataclass(frozen=True, slots=True)
class ResourcesProduced(Event):
    type: ClassVar[str] = "ResourcesProduced"
    total: int
    gains: dict[int, Cards]


@dataclass(frozen=True, slots=True)
class ShortageApplied(Event):
    type: ClassVar[str] = "ShortageApplied"
    card_type: CardType
    wanted: dict[int, int]
    left: int


@dataclass(frozen=True, slots=True)
class FreeResourceChosen(Event):
    type: ClassVar[str] = "FreeResourceChosen"
    seat: int
    resource: CardType | None


@dataclass(frozen=True, slots=True)
class GoldChosen(Event):
    type: ClassVar[str] = "GoldChosen"
    seat: int
    cards: Cards
    reason: Literal["setup", "production", "discovery"]


@dataclass(frozen=True, slots=True)
class CardsDiscarded(Event):
    type: ClassVar[str] = "CardsDiscarded"
    seat: int
    cards: Cards
    reason: Literal["seven", "leaders_discard"]


@dataclass(frozen=True, slots=True)
class CardStolen(Event):
    type: ClassVar[str] = "CardStolen"
    from_seat: int
    to_seat: int
    card_type: CardType
    steal_no: int

    def seen_by(self) -> tuple[int, ...]:
        return (self.from_seat, self.to_seat)

    def public(self) -> Json:
        return {"from_seat": self.from_seat, "to_seat": self.to_seat, "steal_no": self.steal_no}


@dataclass(frozen=True, slots=True)
class CardsTransferred(Event):
    type: ClassVar[str] = "CardsTransferred"
    from_seat: int | None
    to_seat: int
    cards: Cards
    reason: str

    def seen_by(self) -> tuple[int, ...] | None:
        if self.reason in PRIVATE_TRANSFERS and self.from_seat is not None:
            return (self.from_seat, self.to_seat)
        return None

    def public(self) -> Json:
        if self.seen_by() is None:
            return self.to_dict()
        count = sum(self.cards.values())
        return {"from_seat": self.from_seat, "to_seat": self.to_seat, "count": count, "reason": self.reason}


@dataclass(frozen=True, slots=True)
class CommodityExchanged(Event):
    type: ClassVar[str] = "CommodityExchanged"
    seat: int
    target: int
    resource: CardType
    commodity: CardType | None

    def seen_by(self) -> tuple[int, ...]:
        return (self.seat, self.target)

    def public(self) -> Json:
        return {"seat": self.seat, "target": self.target, "had_commodity": self.commodity is not None}


# --- Building ---


@dataclass(frozen=True, slots=True)
class RoadBuilt(Event):
    type: ClassVar[str] = "RoadBuilt"
    seat: int
    edge: str
    cost: Cards


@dataclass(frozen=True, slots=True)
class ShipBuilt(Event):
    type: ClassVar[str] = "ShipBuilt"
    seat: int
    edge: str
    cost: Cards


@dataclass(frozen=True, slots=True)
class ShipMoved(Event):
    type: ClassVar[str] = "ShipMoved"
    seat: int
    from_edge: str
    to_edge: str


@dataclass(frozen=True, slots=True)
class RouteRemoved(Event):
    type: ClassVar[str] = "RouteRemoved"
    seat: int
    edge: str
    piece: RouteKind
    by_seat: int


@dataclass(frozen=True, slots=True)
class SettlementBuilt(Event):
    type: ClassVar[str] = "SettlementBuilt"
    seat: int
    vertex: str
    cost: Cards


@dataclass(frozen=True, slots=True)
class CityBuilt(Event):
    type: ClassVar[str] = "CityBuilt"
    seat: int
    vertex: str
    cost: Cards
    was_laid_down: bool = False


@dataclass(frozen=True, slots=True)
class CityWallBuilt(Event):
    type: ClassVar[str] = "CityWallBuilt"
    seat: int
    vertex: str
    cost: Cards


@dataclass(frozen=True, slots=True)
class CityWallRemoved(Event):
    type: ClassVar[str] = "CityWallRemoved"
    seat: int
    vertex: str


@dataclass(frozen=True, slots=True)
class CityImproved(Event):
    type: ClassVar[str] = "CityImproved"
    seat: int
    track: Track
    level: int
    cost: Cards


@dataclass(frozen=True, slots=True)
class MetropolisAssigned(Event):
    type: ClassVar[str] = "MetropolisAssigned"
    seat: int
    track: Track
    vertex: str
    permanent: bool


@dataclass(frozen=True, slots=True)
class MetropolisTransferred(Event):
    type: ClassVar[str] = "MetropolisTransferred"
    track: Track
    from_seat: int
    from_vertex: str
    to_seat: int
    to_vertex: str
    permanent: bool


@dataclass(frozen=True, slots=True)
class LongestRouteChanged(Event):
    type: ClassVar[str] = "LongestRouteChanged"
    holder: int | None
    previous: int | None
    lengths: dict[int, int]


@dataclass(frozen=True, slots=True)
class HexDiscovered(Event):
    type: ClassVar[str] = "HexDiscovered"
    hex: str
    terrain: Terrain
    number: int | None
    seat: int


@dataclass(frozen=True, slots=True)
class DiscoveryRewardGranted(Event):
    type: ClassVar[str] = "DiscoveryRewardGranted"
    seat: int
    hex: str
    cards: Cards


@dataclass(frozen=True, slots=True)
class IslandBonusAwarded(Event):
    type: ClassVar[str] = "IslandBonusAwarded"
    seat: int
    island: int


# --- Wardens, Raiders, Bandit and Corsair ---


@dataclass(frozen=True, slots=True)
class KnightRecruited(Event):
    type: ClassVar[str] = "KnightRecruited"
    seat: int
    knight_id: str
    vertex: str
    cost: Cards


@dataclass(frozen=True, slots=True)
class KnightPromoted(Event):
    type: ClassVar[str] = "KnightPromoted"
    seat: int
    knight_id: str
    vertex: str
    level: int
    cost: Cards


@dataclass(frozen=True, slots=True)
class KnightActivated(Event):
    type: ClassVar[str] = "KnightActivated"
    seat: int
    knight_id: str
    vertex: str
    cost: Cards


@dataclass(frozen=True, slots=True)
class KnightsActivatedAll(Event):
    type: ClassVar[str] = "KnightsActivatedAll"
    seat: int
    knight_ids: list[str]


@dataclass(frozen=True, slots=True)
class KnightDeactivated(Event):
    type: ClassVar[str] = "KnightDeactivated"
    seat: int
    knight_id: str
    vertex: str


@dataclass(frozen=True, slots=True)
class KnightsDeactivatedAll(Event):
    type: ClassVar[str] = "KnightsDeactivatedAll"


@dataclass(frozen=True, slots=True)
class KnightMoved(Event):
    type: ClassVar[str] = "KnightMoved"
    seat: int
    knight_id: str
    from_vertex: str
    to_vertex: str


@dataclass(frozen=True, slots=True)
class KnightDisplaced(Event):
    type: ClassVar[str] = "KnightDisplaced"
    seat: int
    knight_id: str
    vertex: str
    by_seat: int


@dataclass(frozen=True, slots=True)
class KnightPlaced(Event):
    type: ClassVar[str] = "KnightPlaced"
    seat: int
    knight_id: str
    vertex: str
    level: int
    active: bool
    reason: Literal["relocated", "defect_knight"]


@dataclass(frozen=True, slots=True)
class KnightRemoved(Event):
    type: ClassVar[str] = "KnightRemoved"
    seat: int
    knight_id: str
    vertex: str
    level: int
    reason: Literal["no_place", "defect_knight"]


@dataclass(frozen=True, slots=True)
class BarbarianAdvanced(Event):
    type: ClassVar[str] = "BarbarianAdvanced"
    position: int


@dataclass(frozen=True, slots=True)
class CityPillaged(Event):
    type: ClassVar[str] = "CityPillaged"
    seat: int
    vertex: str
    laid_down: bool


@dataclass(frozen=True, slots=True)
class DefenderRewarded(Event):
    type: ClassVar[str] = "DefenderRewarded"
    seat: int


@dataclass(frozen=True, slots=True)
class BarbarianAttackStarted(Event):
    """How the attack ends. It comes before the choices that follow from it, so that everybody sees why they come."""

    type: ClassVar[str] = "BarbarianAttackStarted"
    strength: int
    contributions: dict[int, int]
    winner: Literal["barbarians", "players"]
    losing: list[int]  # who loses a City
    rewarded: int | None
    drawing: list[int]
    first: bool  # the first attack of the game


@dataclass(frozen=True, slots=True)
class BarbarianAttackResolved(Event):
    type: ClassVar[str] = "BarbarianAttackResolved"
    strength: int
    contributions: dict[int, int]
    winner: Literal["barbarians", "players"]
    pillaged: list[Json]
    rewarded: int | None
    drawing: list[int]


@dataclass(frozen=True, slots=True)
class RobberActivated(Event):
    type: ClassVar[str] = "RobberActivated"
    hex: str


@dataclass(frozen=True, slots=True)
class PirateActivated(Event):
    type: ClassVar[str] = "PirateActivated"
    hex: str


@dataclass(frozen=True, slots=True)
class RobberMoved(Event):
    type: ClassVar[str] = "RobberMoved"
    seat: int
    from_hex: str
    to_hex: str
    reason: Literal["seven", "knight", "robber_tax"]


@dataclass(frozen=True, slots=True)
class PirateMoved(Event):
    type: ClassVar[str] = "PirateMoved"
    seat: int
    from_hex: str
    to_hex: str
    reason: Literal["seven", "knight"]


# --- Progress cards ---


@dataclass(frozen=True, slots=True)
class ProgressCardDrawn(Event):
    type: ClassVar[str] = "ProgressCardDrawn"
    seat: int
    track: Track
    card_id: str
    card_type: str

    def seen_by(self) -> tuple[int, ...]:
        return (self.seat,)

    def public(self) -> Json:
        return {"seat": self.seat, "track": self.track}


@dataclass(frozen=True, slots=True)
class VpCardRevealed(Event):
    type: ClassVar[str] = "VpCardRevealed"
    seat: int
    track: Track
    card_id: str
    card_type: str


@dataclass(frozen=True, slots=True)
class ProgressCardPlayed(Event):
    type: ClassVar[str] = "ProgressCardPlayed"
    seat: int
    card_id: str
    card_type: str
    params: Json


@dataclass(frozen=True, slots=True)
class ProgressCardReturned(Event):
    type: ClassVar[str] = "ProgressCardReturned"
    card_id: str
    track: Track

    def seen_by(self) -> tuple[int, ...]:
        return ()

    def public(self) -> Json | None:
        return None


@dataclass(frozen=True, slots=True)
class ProgressCardDiscarded(Event):
    type: ClassVar[str] = "ProgressCardDiscarded"
    seat: int
    track: Track
    card_id: str
    card_type: str

    def seen_by(self) -> tuple[int, ...]:
        return (self.seat,)

    def public(self) -> Json:
        return {"seat": self.seat, "track": self.track}


@dataclass(frozen=True, slots=True)
class ProgressCardStolen(Event):
    type: ClassVar[str] = "ProgressCardStolen"
    from_seat: int
    to_seat: int
    card_id: str | None
    card_type: str | None

    def seen_by(self) -> tuple[int, ...]:
        return (self.from_seat, self.to_seat)

    def public(self) -> Json:
        return {"from_seat": self.from_seat, "to_seat": self.to_seat, "taken": self.card_id is not None}


@dataclass(frozen=True, slots=True)
class MerchantPlaced(Event):
    type: ClassVar[str] = "MerchantPlaced"
    seat: int
    hex: str
    from_seat: int | None


@dataclass(frozen=True, slots=True)
class TradeRateBoosted(Event):
    type: ClassVar[str] = "TradeRateBoosted"
    seat: int
    card_type: CardType


@dataclass(frozen=True, slots=True)
class CommodityExchangeStarted(Event):
    type: ClassVar[str] = "CommodityExchangeStarted"
    seat: int
    targets: list[int]


@dataclass(frozen=True, slots=True)
class NumberTokensSwapped(Event):
    type: ClassVar[str] = "NumberTokensSwapped"
    hex_a: str
    hex_b: str
    number_a: int
    number_b: int


# --- Trading ---


@dataclass(frozen=True, slots=True)
class BankTraded(Event):
    type: ClassVar[str] = "BankTraded"
    seat: int
    give: Cards
    receive: Cards


@dataclass(frozen=True, slots=True)
class TradeOffered(Event):
    type: ClassVar[str] = "TradeOffered"
    offer_id: str
    seat: int
    give: Cards
    receive: Cards
    to: list[int]
    replies_to: str | None


@dataclass(frozen=True, slots=True)
class TradeResponded(Event):
    type: ClassVar[str] = "TradeResponded"
    offer_id: str
    seat: int
    response: Literal["accept", "decline"]


@dataclass(frozen=True, slots=True)
class TradeExecuted(Event):
    type: ClassVar[str] = "TradeExecuted"
    offer_id: str
    seat: int
    with_seat: int
    give: Cards
    receive: Cards


@dataclass(frozen=True, slots=True)
class TradeCancelled(Event):
    type: ClassVar[str] = "TradeCancelled"
    offer_id: str
    reason: Literal["cancelled", "turn_ended", "cannot_pay"]


# --- Decisions, seats and tests ---


@dataclass(frozen=True, slots=True)
class DecisionRequested(Event):
    type: ClassVar[str] = "DecisionRequested"
    decision_id: str
    batch_id: str
    kind: DecisionKind
    seat: int
    payload: Json
    count: int | None = None

    def seen_by(self) -> tuple[int, ...]:
        return (self.seat,)

    def public(self) -> Json:
        return {"decision_id": self.decision_id, "kind": self.kind, "seat": self.seat, "count": self.count}


@dataclass(frozen=True, slots=True)
class DecisionResolved(Event):
    type: ClassVar[str] = "DecisionResolved"
    decision_id: str
    kind: DecisionKind
    seat: int
    answer: Json
    auto: bool = False

    def seen_by(self) -> tuple[int, ...]:
        return (self.seat,)

    def public(self) -> Json:
        return {"decision_id": self.decision_id, "kind": self.kind, "seat": self.seat, "auto": self.auto}


@dataclass(frozen=True, slots=True)
class DecisionBatchClosed(Event):
    type: ClassVar[str] = "DecisionBatchClosed"
    batch_id: str


@dataclass(frozen=True, slots=True)
class FlowChanged(Event):
    type: ClassVar[str] = "FlowChanged"
    flow: list[Json]

    def seen_by(self) -> tuple[int, ...]:
        return ()

    def public(self) -> Json | None:
        return None


@dataclass(frozen=True, slots=True)
class SeatResigned(Event):
    type: ClassVar[str] = "SeatResigned"
    seat: int


@dataclass(frozen=True, slots=True)
class SeatControllerChanged(Event):
    type: ClassVar[str] = "SeatControllerChanged"
    seat: int
    controller: Controller
    reason: Literal["resigned", "offline", "timeouts", "returned"]


@dataclass(frozen=True, slots=True)
class TestSituationLoaded(Event):
    type: ClassVar[str] = "TestSituationLoaded"
    name: str
    state: Json

    def seen_by(self) -> tuple[int, ...]:
        return ()

    def public(self) -> Json:
        return {"name": self.name}


@dataclass(frozen=True, slots=True)
class TestStateChanged(Event):
    type: ClassVar[str] = "TestStateChanged"
    change: str
    data: Json

    def seen_by(self) -> tuple[int, ...]:
        return ()

    def public(self) -> Json:
        return {"change": self.change}


EVENTS: dict[str, type[Event]] = {event.type: event for event in Event.__subclasses__()}
