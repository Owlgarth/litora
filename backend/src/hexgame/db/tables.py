"""The tables as Python classes. The migrations create them, `hexgame migrate --check` compares both."""

from datetime import UTC, datetime
from typing import Any, ClassVar
from uuid import UUID

from sqlalchemy import (
    JSON,
    BigInteger,
    DateTime,
    Dialect,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Integer,
    LargeBinary,
    SmallInteger,
    Text,
    TypeDecorator,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.sql.compiler import SQLCompiler
from sqlalchemy.sql.functions import FunctionElement, now


class Time(TypeDecorator[datetime]):
    """A moment. PostgreSQL keeps its time zone. SQLite drops it, so there everything is saved in UTC."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None or dialect.name != "sqlite":
            return value
        return value.astimezone(UTC).replace(tzinfo=None)

    def process_result_value(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None or value.tzinfo:
            return value
        return value.replace(tzinfo=UTC)


@compiles(now, "sqlite")
def _now_for_sqlite(element: now, compiler: SQLCompiler, **options: object) -> str:
    """`func.now()` of SQLite only counts whole seconds. This is written like the times that Time saves."""
    return "strftime('%Y-%m-%d %H:%M:%f', 'now') || '000'"


class SecondsSince(FunctionElement[float]):
    """How long ago a moment was, by the clock of the database."""

    type = Float()
    inherit_cache = True


@compiles(SecondsSince)
def _seconds_since(element: SecondsSince, compiler: SQLCompiler, **options: Any) -> str:
    return f"EXTRACT(epoch FROM now() - {compiler.process(element.clauses, **options)})"


@compiles(SecondsSince, "sqlite")
def _seconds_since_sqlite(element: SecondsSince, compiler: SQLCompiler, **options: Any) -> str:
    return f"(julianday('now') - julianday({compiler.process(element.clauses, **options)})) * 86400.0"


# Every column has a type for each of the two databases.
Number64 = BigInteger().with_variant(Integer, "sqlite")  # only this one counts up by itself there


class Base(DeclarativeBase):
    type_annotation_map: ClassVar = {
        str: Text,
        bytes: LargeBinary,
        datetime: Time,
        # None is an empty field, not the JSON value null
        dict[str, Any]: JSON(none_as_null=True).with_variant(JSONB(none_as_null=True), "postgresql"),
        list[int]: JSON(none_as_null=True).with_variant(ARRAY(SmallInteger), "postgresql"),
    }


class User(Base):
    __tablename__ = "users"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    nickname: Mapped[str]
    email: Mapped[str | None] = mapped_column(unique=True)  # written in small letters. Only its owner ever sees it
    password_hash: Mapped[str | None]
    locale: Mapped[str] = mapped_column(server_default="en")
    settings: Mapped[dict[str, Any]] = mapped_column(server_default="{}")
    device_code_hash: Mapped[bytes | None] = mapped_column(unique=True)
    device_code_expires_at: Mapped[datetime | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    last_seen_at: Mapped[datetime] = mapped_column(server_default=func.now())
    deleted_at: Mapped[datetime | None]


class AuthSession(Base):
    __tablename__ = "auth_sessions"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    token_hash: Mapped[bytes] = mapped_column(unique=True)
    user_agent: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    last_seen_at: Mapped[datetime] = mapped_column(server_default=func.now())
    expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]
    by_code: Mapped[bool] = mapped_column(server_default="false", default=False)  # signed in with a device code


class Friendship(Base):
    """One request. Without accepted_at, the other person has not answered yet."""

    __tablename__ = "friendships"

    requester_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    addressee_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    accepted_at: Mapped[datetime | None]


class Notification(Base):
    """Something to tell somebody, until they put it away."""

    __tablename__ = "notifications"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str]
    from_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Invite(Base):
    """A friend is asked into a waiting room."""

    __tablename__ = "invites"

    game_id: Mapped[UUID] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), primary_key=True)
    to_user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    from_user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    declined_at: Mapped[datetime | None]


class Game(Base):
    __tablename__ = "games"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    status: Mapped[str]
    invite_code: Mapped[str | None] = mapped_column(unique=True)
    host_user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    player_count: Mapped[int] = mapped_column(SmallInteger)
    scenario_id: Mapped[str]
    scenario_version: Mapped[int]
    scenario_def: Mapped[dict[str, Any]]
    rules_config: Mapped[dict[str, Any]]
    is_test: Mapped[bool] = mapped_column(server_default="false", default=False)
    timers: Mapped[dict[str, Any]] = mapped_column(server_default="{}")
    bot_options: Mapped[dict[str, Any]] = mapped_column(server_default="{}")
    language: Mapped[str] = mapped_column(server_default="en", default="en")  # of the host. Nothing reads it any more
    engine_version: Mapped[str]
    rng_seed: Mapped[bytes | None]
    bot_seed: Mapped[int | None] = mapped_column(BigInteger)
    head_step: Mapped[int] = mapped_column(server_default="0", default=0)
    head_seq: Mapped[int] = mapped_column(BigInteger, server_default="0", default=0)
    head_state_hash: Mapped[bytes | None]
    turn_deadline: Mapped[datetime | None]
    decision_deadline: Mapped[datetime | None]
    winner_seat: Mapped[int | None] = mapped_column(SmallInteger)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    started_at: Mapped[datetime | None]
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now())
    finished_at: Mapped[datetime | None]


class GameSeat(Base):
    __tablename__ = "game_seats"

    game_id: Mapped[UUID] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), primary_key=True)
    seat: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    controller: Mapped[str]
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    bot_difficulty: Mapped[str | None]
    bot_effort: Mapped[str | None]
    display_name: Mapped[str | None]
    color_key: Mapped[str | None]
    joined_at: Mapped[datetime | None]
    resigned_at: Mapped[datetime | None]
    final_vp: Mapped[int | None] = mapped_column(SmallInteger)
    final_rank: Mapped[int | None] = mapped_column(SmallInteger)


class Move(Base):
    __tablename__ = "moves"

    game_id: Mapped[UUID] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), primary_key=True)
    step: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    turn_no: Mapped[int]
    phase: Mapped[str]
    active_seat: Mapped[int | None] = mapped_column(SmallInteger)
    seat: Mapped[int | None] = mapped_column(SmallInteger)
    actor_kind: Mapped[str]
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    command_kind: Mapped[str]
    command: Mapped[dict[str, Any]]
    decision_id: Mapped[str | None]
    client_msg_id: Mapped[UUID | None]
    seq_from: Mapped[int] = mapped_column(BigInteger)
    seq_to: Mapped[int] = mapped_column(BigInteger)
    state_hash_after: Mapped[bytes]
    vp_after: Mapped[list[int]]
    actor_meta: Mapped[dict[str, Any] | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class StoredEvent(Base):
    __tablename__ = "events"
    __table_args__ = (ForeignKeyConstraint(["game_id", "step"], ["moves.game_id", "moves.step"], ondelete="CASCADE"),)

    game_id: Mapped[UUID] = mapped_column(primary_key=True)
    seq: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    step: Mapped[int]
    type: Mapped[str]
    type_version: Mapped[int] = mapped_column(SmallInteger, server_default="1", default=1)
    payload: Mapped[dict[str, Any]]
    visible_to: Mapped[list[int] | None]
    public_payload: Mapped[dict[str, Any] | None]


class Snapshot(Base):
    __tablename__ = "snapshots"

    game_id: Mapped[UUID] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), primary_key=True)
    step: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    seq: Mapped[int] = mapped_column(BigInteger)
    reason: Mapped[str]
    engine_version: Mapped[str]
    format_version: Mapped[int]
    codec: Mapped[str] = mapped_column(server_default="zstd+json", default="zstd+json")
    state: Mapped[bytes]
    state_hash: Mapped[bytes]
    size_bytes: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class RejectedCommand(Base):
    __tablename__ = "rejected_commands"

    id: Mapped[int] = mapped_column(Number64, Identity(always=True), primary_key=True)
    game_id: Mapped[UUID] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"))
    at_step: Mapped[int]
    seat: Mapped[int | None] = mapped_column(SmallInteger)
    actor_kind: Mapped[str]
    user_id: Mapped[UUID | None]
    command: Mapped[dict[str, Any]]
    error_code: Mapped[str]
    rule_id: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class LobbyMessage(Base):
    """What somebody has written in the waiting room. The text of a stranger. The start of the game deletes it."""

    __tablename__ = "lobby_messages"

    id: Mapped[int] = mapped_column(Number64, Identity(always=True), primary_key=True)
    game_id: Mapped[UUID] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"))
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    text: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class TableMessage(Base):
    """What somebody has said at the table. The text of a stranger."""

    __tablename__ = "table_messages"

    id: Mapped[int] = mapped_column(Number64, Identity(always=True), primary_key=True)
    game_id: Mapped[UUID] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"))
    seat: Mapped[int] = mapped_column(SmallInteger)
    to_seat: Mapped[int | None] = mapped_column(SmallInteger)
    at_seq: Mapped[int] = mapped_column(BigInteger)
    text: Mapped[str | None]
    ready: Mapped[str | None]  # the name of a ready sentence, in place of a text
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class TableReaction(Base):
    """An emoji on an event or on a message."""

    __tablename__ = "table_reactions"

    game_id: Mapped[UUID] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), primary_key=True)
    seat: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    target: Mapped[str] = mapped_column(primary_key=True)
    target_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    emoji: Mapped[str]
    at_seq: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
