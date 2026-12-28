"""Everything a player can tell the engine to do. All places are string IDs."""

from dataclasses import dataclass, field
from typing import ClassVar, Literal

from hexgame.engine.words import Cards, CardType, Controller, Json, RouteKind, Track


@dataclass(frozen=True, slots=True)
class PlaceSetupSettlement:
    kind: ClassVar[str] = "place_setup_settlement"
    vertex: str


@dataclass(frozen=True, slots=True)
class PlaceSetupCity:
    kind: ClassVar[str] = "place_setup_city"
    vertex: str


@dataclass(frozen=True, slots=True)
class PlaceSetupRoute:
    kind: ClassVar[str] = "place_setup_route"
    edge: str
    piece: RouteKind


@dataclass(frozen=True, slots=True)
class RollDice:
    kind: ClassVar[str] = "roll_dice"


@dataclass(frozen=True, slots=True)
class PlayProgressCard:
    kind: ClassVar[str] = "play_progress_card"
    card_id: str
    params: Json = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class BuildRoad:
    kind: ClassVar[str] = "build_road"
    edge: str


@dataclass(frozen=True, slots=True)
class BuildShip:
    kind: ClassVar[str] = "build_ship"
    edge: str


@dataclass(frozen=True, slots=True)
class MoveShip:
    kind: ClassVar[str] = "move_ship"
    from_edge: str
    to_edge: str


@dataclass(frozen=True, slots=True)
class BuildSettlement:
    kind: ClassVar[str] = "build_settlement"
    vertex: str


@dataclass(frozen=True, slots=True)
class BuildCity:
    kind: ClassVar[str] = "build_city"
    vertex: str


@dataclass(frozen=True, slots=True)
class BuildCityWall:
    kind: ClassVar[str] = "build_city_wall"
    vertex: str


@dataclass(frozen=True, slots=True)
class ImproveCity:
    kind: ClassVar[str] = "improve_city"
    track: Track
    metropolis_vertex: str | None = None


@dataclass(frozen=True, slots=True)
class RecruitKnight:
    kind: ClassVar[str] = "recruit_knight"
    vertex: str


@dataclass(frozen=True, slots=True)
class PromoteKnight:
    kind: ClassVar[str] = "promote_knight"
    vertex: str


@dataclass(frozen=True, slots=True)
class ActivateKnight:
    kind: ClassVar[str] = "activate_knight"
    vertex: str


@dataclass(frozen=True, slots=True)
class MoveKnight:
    kind: ClassVar[str] = "move_knight"
    from_vertex: str
    to_vertex: str


@dataclass(frozen=True, slots=True)
class DisplaceKnight:
    kind: ClassVar[str] = "displace_knight"
    from_vertex: str
    to_vertex: str


@dataclass(frozen=True, slots=True)
class ChaseRobber:
    kind: ClassVar[str] = "chase_robber"
    knight_vertex: str
    hex: str


@dataclass(frozen=True, slots=True)
class ChasePirate:
    kind: ClassVar[str] = "chase_pirate"
    knight_vertex: str
    hex: str


@dataclass(frozen=True, slots=True)
class BankTrade:
    kind: ClassVar[str] = "bank_trade"
    give: Cards
    receive: Cards


@dataclass(frozen=True, slots=True)
class ProposeTrade:
    kind: ClassVar[str] = "propose_trade"
    give: Cards
    receive: Cards
    to: list[int] | Literal["all"] = "all"
    replies_to: str | None = None


@dataclass(frozen=True, slots=True)
class RespondTrade:
    kind: ClassVar[str] = "respond_trade"
    offer_id: str
    response: Literal["accept", "decline"]


@dataclass(frozen=True, slots=True)
class ConfirmTrade:
    kind: ClassVar[str] = "confirm_trade"
    offer_id: str
    with_seat: int


@dataclass(frozen=True, slots=True)
class CancelTrade:
    kind: ClassVar[str] = "cancel_trade"
    offer_id: str


@dataclass(frozen=True, slots=True)
class CommodityExchangeOffer:
    kind: ClassVar[str] = "commodity_exchange_offer"
    target: int
    resource: CardType


@dataclass(frozen=True, slots=True)
class DiscardProgressCard:
    kind: ClassVar[str] = "discard_progress_card"
    card_id: str


@dataclass(frozen=True, slots=True)
class EndTurn:
    kind: ClassVar[str] = "end_turn"


@dataclass(frozen=True, slots=True)
class ResolveDecision:
    kind: ClassVar[str] = "resolve_decision"
    decision_id: str
    payload: Json


type Command = (
    PlaceSetupSettlement
    | PlaceSetupCity
    | PlaceSetupRoute
    | RollDice
    | PlayProgressCard
    | BuildRoad
    | BuildShip
    | MoveShip
    | BuildSettlement
    | BuildCity
    | BuildCityWall
    | ImproveCity
    | RecruitKnight
    | PromoteKnight
    | ActivateKnight
    | MoveKnight
    | DisplaceKnight
    | ChaseRobber
    | ChasePirate
    | BankTrade
    | ProposeTrade
    | RespondTrade
    | ConfirmTrade
    | CancelTrade
    | CommodityExchangeOffer
    | DiscardProgressCard
    | EndTurn
    | ResolveDecision
)


@dataclass(frozen=True, slots=True)
class ResignSeat:
    """TRN-12. A bot plays the seat until the end."""

    kind: ClassVar[str] = "resign_seat"
    seat: int


@dataclass(frozen=True, slots=True)
class SetController:
    """TRN-11, TRN-12."""

    kind: ClassVar[str] = "set_controller"
    seat: int
    controller: Controller
    reason: Literal["offline", "timeouts", "returned"]


@dataclass(frozen=True, slots=True)
class ForceEndTurn:
    """TRN-11: the time of the active player is over."""

    kind: ClassVar[str] = "force_end_turn"


@dataclass(frozen=True, slots=True)
class EndGame:
    """VP-13: the game ends without a winner."""

    kind: ClassVar[str] = "end_game"
    reason: Literal["no_players", "ended_by_host"]


type SystemCommand = ResignSeat | SetController | ForceEndTurn | EndGame

COMMANDS: dict[str, type[Command]] = {command.kind: command for command in Command.__value__.__args__}
