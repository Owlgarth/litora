"""Everything that travels between browser and server. The browser gets its TypeScript types from these classes."""

from dataclasses import MISSING, fields
from datetime import datetime
from typing import Annotated, Any, Literal, Self, get_type_hints
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    TypeAdapter,
    ValidationError,
    create_model,
    model_validator,
)

from hexgame.engine.commands import COMMANDS, Command
from hexgame.engine.view import MapShape, SeenEvent, View
from hexgame.engine.words import Controller, ErrorCode, Json
from hexgame.services.table import LONGEST_TEXT, Emoji, Ready, Target

type Nickname = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=24)]
type BotLevel = Literal["easy", "medium", "ai"]  # hard comes with its bot
type BotEffort = Literal["low", "medium", "high", "max"]  # how hard an AI bot thinks
type BotSpeed = Literal["fast", "normal", "slow"]
type TradeWait = Literal[15, 30, 45, 60]  # seconds
type MapName = Literal["the_bay", "four_corners", "three_large_islands", "long_shore"]
type Seconds = Annotated[int, Field(ge=120, le=3600)] | None
type ColorKey = Literal[
    "yellow",
    "violet",
    "magenta",
    "black",
    "lime",
    "mint",
    "turquoise",
    "cyan",
    "periwinkle",
    "navy",
    "plum",
    "orchid",
    "rose",
    "coral",
    "burgundy",
    "olive",
]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --- Requests ---


# A password is not cut at the ends: spaces belong to it. The longest one keeps the work for each guess small.
type Email = Annotated[str, StringConstraints(strip_whitespace=True, max_length=254)]
type NewPassword = Annotated[str, StringConstraints(min_length=8, max_length=128)]
type Password = Annotated[str, StringConstraints(max_length=128)]


class NewProfile(Strict):
    nickname: Nickname
    email: Email
    password: NewPassword


class SignIn(Strict):
    email: Email
    password: Password


class NewEmail(Strict):
    email: Email
    password: NewPassword


class PasswordChange(Strict):
    current_password: Password | None = None  # not needed right after a device code
    new_password: NewPassword


class AskFriend(Strict):
    user_id: UUID


class AskByName(Strict):
    nickname: Nickname


class NewInvite(Strict):
    user_id: UUID


class DeviceCodeIn(Strict):
    code: Annotated[str, StringConstraints(min_length=8, max_length=12)]


class JoinGame(Strict):
    seat: Annotated[int, Field(ge=0, le=5)] | None = None


class SeatChange(Strict):
    type: Literal["open", "bot"]
    difficulty: BotLevel = "easy"
    effort: BotEffort = "medium"  # only an AI bot has one


class SeatColorChange(Strict):
    color_key: ColorKey


class MySeatChange(Strict):
    seat: Annotated[int, Field(ge=0, le=5)] | None = None
    color_key: ColorKey | None = None


class Timers(Strict):
    turn_timeout_s: Seconds = None
    decision_timeout_s: Seconds = None
    trade_wait_s: TradeWait = 30


class GameChange(Strict):
    """Only the fields that are there are changed."""

    scenario_id: MapName | None = None
    player_count: Literal[3, 4, 5, 6] | None = None
    vp_target: Annotated[int, Field(ge=10, le=25)] | None = None
    timers: Timers | None = None


class BotChange(Strict):
    """How all bots of a game play. Only the fields that are there are changed."""

    offers_per_turn: Literal[0, 1, 2] | None = None
    speed: BotSpeed | None = None
    trade_wait_s: TradeWait | None = None


class GiveToBot(Strict):
    difficulty: Literal["easy"] = "easy"  # whoever stands in for a person is Easy


class DiceOut(BaseModel):
    counts: dict[int, int]  # how often each sum came up; sums that never came are left out


class CommentOut(BaseModel):
    """Why an AI bot has made a move, for reading after the game. It calls the players P0 to P3."""

    seat: int
    turn: int  # 0: the setup
    text: str


class LobbyTalkIn(Strict):
    text: Annotated[str, Field(min_length=1, max_length=LONGEST_TEXT)]


class ReportIn(Strict):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


# --- Answers ---


class ErrorBody(BaseModel):
    code: str
    message_key: str  # errors.<code in small letters>
    details: Json


class ErrorOut(BaseModel):
    error: ErrorBody


class UserOut(BaseModel):
    """The person who asks. Nobody else gets this: it has the email."""

    id: UUID
    nickname: str
    email: str | None  # None: signed in with only a nickname, before there were passwords
    password_needed: bool  # False: a new password needs no old one


class PersonOut(BaseModel):
    """Another person."""

    user_id: UUID
    nickname: str


class AskedOut(PersonOut):
    friends: bool  # they had asked me already, so this was a yes


class InviteOut(BaseModel):
    game_id: UUID
    from_name: str
    scenario_id: str
    vp_target: int
    open_seats: int
    seconds_ago: float  # when the answer was sent. The clock of a device can be wrong


class RequestOut(PersonOut):
    seconds_ago: float


class NoticeOut(BaseModel):
    """Something to read and put away."""

    id: UUID
    kind: Literal["friend_accepted"]
    nickname: str
    seconds_ago: float


class SocialOut(BaseModel):
    friends: list[PersonOut]
    requests: list[RequestOut]  # they have asked me
    sent: list[UUID]  # I have asked them
    invites: list[InviteOut]
    notices: list[NoticeOut]


class PlayedSeatOut(BaseModel):
    user_id: UUID | None
    name: str
    you: bool
    points: int
    place: int


class PlayedOut(BaseModel):
    id: UUID
    finished_at: datetime
    scenario_id: str
    is_test: bool
    winner: bool  # False: the game was ended early
    players: list[PlayedSeatOut]  # the best first


class LobbyInvite(BaseModel):
    user_id: UUID
    declined: bool


class DeviceCodeOut(BaseModel):
    code: str
    expires_at: datetime
    seconds_left: float  # when the answer was sent. The clock of a device can be wrong


class DeviceCodeState(BaseModel):
    expires_at: datetime | None  # of the code that can still be used. The code itself is not saved anywhere


class SeatOut(BaseModel):
    seat: int
    controller: Literal["open", "human", "bot"]
    name: str | None
    color_key: ColorKey | None
    difficulty: str | None
    effort: BotEffort | None
    online: bool
    you: bool
    user_id: UUID | None  # of a person, to add them as a friend


class TimersOut(BaseModel):
    turn_timeout_s: int | None
    decision_timeout_s: int | None
    trade_wait_s: int


class BotsOut(BaseModel):
    offers_per_turn: Literal[0, 1, 2]
    speed: BotSpeed


class GameOut(BaseModel):
    """A lobby, or a line in the list of my games."""

    id: UUID
    status: Literal["lobby", "in_progress", "finished", "abandoned"]
    invite_code: str | None
    you_are_host: bool
    is_test: bool
    is_tutorial: bool
    player_count: int
    scenario_id: str
    vp_target: int
    timers: TimersOut
    bots: BotsOut
    seats: list[SeatOut]
    can_start: bool
    updated_at: datetime
    winner_seat: int | None


class LessonOut(BaseModel):
    """One step of the tutorial. Its text is on the page, under the same name."""

    name: str
    seq: int  # it belongs to the position after this event
    command: Json | None  # the only move that is possible then. None: only to read


class PlayersOut(BaseModel):
    """How many people can play on a map."""

    min: int
    max: int


class ScenarioOut(BaseModel):
    """What everybody may see of a map before the start: land, sea and harbor places."""

    id: MapName
    players: PlayersOut
    vp_target: int
    shape: MapShape
    islands: dict[str, int]  # land hex to island
    harbors: list[str]  # edges, with as many players as possible
    harbors_for_three: list[str]


# --- Live connection: browser to server ---


def _command_model(kind: str, command: type[Command]) -> type[BaseModel]:
    hints = get_type_hints(command)
    values: dict[str, Any] = {"kind": (Literal[kind], kind)}
    for entry in fields(command):
        default = ... if entry.default is MISSING else entry.default
        values[entry.name] = (hints[entry.name], {} if entry.default_factory is not MISSING else default)
    return create_model(f"{command.__name__}Command", __config__=ConfigDict(extra="forbid", strict=True), **values)


COMMAND_MODELS = {kind: _command_model(kind, command) for kind, command in COMMANDS.items()}


def parse_command(data: Json) -> Command | None:
    """None if this is not a command. The engine checks everything else."""
    model = COMMAND_MODELS.get(str(data.get("kind")))
    if model is None:
        return None
    try:
        checked = model.model_validate(data)
    except ValidationError:
        return None
    values = {name: getattr(checked, name) for name in model.model_fields if name != "kind"}
    return COMMANDS[data["kind"]](**values)


class CommandMessage(Strict):
    type: Literal["command"]
    id: UUID  # the browser makes it. The same ID twice is done only once
    command: Json  # one of the ...Command types


class ResyncMessage(Strict):
    type: Literal["resync"]
    after_seq: int


class TradeTableMessage(Strict):
    """A person has the trade table open. The bot whose turn it is waits a moment."""

    type: Literal["trade_table"]
    open: bool


class SayMessage(Strict):
    """A message to the table. Everybody reads it. `to` only says who is meant. The answer is a `command_result`."""

    type: Literal["say"]
    id: UUID
    to: int | None
    text: Annotated[str, Field(min_length=1, max_length=LONGEST_TEXT)] | None = None
    ready: Ready | None = None

    @model_validator(mode="after")
    def _either_or(self) -> Self:
        if (self.text is None) == (self.ready is None):
            raise ValueError("either a text or a ready sentence")
        return self


class ReactMessage(Strict):
    """An emoji on an event or a message. None takes it back."""

    type: Literal["react"]
    id: UUID
    target: Target
    target_id: int
    emoji: Emoji | None


type ClientMessage = Annotated[
    CommandMessage | ResyncMessage | TradeTableMessage | SayMessage | ReactMessage, Field(discriminator="type")
]
CLIENT_MESSAGE: TypeAdapter[Any] = TypeAdapter(ClientMessage)


# --- Live connection: server to browser ---


class LivePlayer(BaseModel):
    seat: int
    name: str
    color_key: ColorKey
    controller: Controller
    online: bool
    can_return: bool  # a bot plays for this person at the moment
    away: bool  # the AI service does not answer, so the Medium bot plays
    thinking: bool  # the AI service has been asked and has not answered yet


class LobbyTalk(BaseModel):
    """What somebody writes in the waiting room. This is the text of a stranger: show it as plain text only."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    seat: int | None  # where this person sits now. None: they have left
    you: bool
    text: str


class LobbyMessage(BaseModel):
    type: Literal["lobby"] = "lobby"
    lobby: GameOut
    talk: list[LobbyTalk]  # the newest ones, in order
    invites: list[LobbyInvite]  # friends who were asked and have not come yet


class WelcomeMessage(BaseModel):
    type: Literal["welcome"] = "welcome"
    seat: int
    seq: int
    view: View
    shape: MapShape
    players: list[LivePlayer]
    game: GameOut


class UpdateMessage(BaseModel):
    type: Literal["update"] = "update"
    from_seq: int
    to_seq: int
    events: list[SeenEvent]
    view: View


class CommandResultMessage(BaseModel):
    type: Literal["command_result"] = "command_result"
    id: UUID
    ok: bool
    error: ErrorBody | None = None


class PresenceMessage(BaseModel):
    type: Literal["presence"] = "presence"
    players: list[LivePlayer]


class TimerMessage(BaseModel):
    type: Literal["timer"] = "timer"
    kind: Literal["turn", "decision"]
    deadline: datetime | None
    seconds_left: float | None  # when the message was sent. The clock of a device can be wrong


class TalkMessage(BaseModel):
    """What somebody says at the table. This is the text of a stranger: show it as plain text only."""

    type: Literal["talk"] = "talk"
    id: int
    seat: int
    to: int | None
    text: str | None
    ready: Ready | None  # in place of the text. The page has the sentence in the language of its reader
    seq: int  # it was said after this event
    new: bool  # false: said before this page was opened


class ReactionMessage(BaseModel):
    type: Literal["reaction"] = "reaction"
    seat: int
    target: Target
    target_id: int
    emoji: Emoji | None  # None: taken back
    new: bool


class ClosedMessage(BaseModel):
    """The lobby was deleted, or this person left."""

    type: Literal["closed"] = "closed"


class PingMessage(BaseModel):
    """Every 20 seconds. If nothing comes for 45 seconds, the browser connects again."""

    type: Literal["ping"] = "ping"


type ServerMessage = Annotated[
    LobbyMessage
    | WelcomeMessage
    | UpdateMessage
    | CommandResultMessage
    | PresenceMessage
    | TimerMessage
    | TalkMessage
    | ReactionMessage
    | ClosedMessage
    | PingMessage,
    Field(discriminator="type"),
]


def error_body(code: str, details: Json) -> ErrorBody:
    return ErrorBody(code=code, message_key=f"errors.{code.lower()}", details=details)


class LiveTypes(BaseModel):
    """Never sent. It brings the types of the live connection into the description of the API."""

    client: ClientMessage
    server: ServerMessage
    error_code: ErrorCode
