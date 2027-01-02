"""Canonical JSON saving and loading for game states and events."""

import hashlib
import json
import types
import typing
from dataclasses import fields, is_dataclass
from typing import TypeAliasType, cast

from hexgame.engine.events import EVENTS, Event
from hexgame.engine.state import GameState, Topology
from hexgame.engine.topology import with_harbors
from hexgame.engine.words import Json


def to_plain(value: object) -> object:
    """Convert dataclasses and containers to values accepted by JSON."""
    if is_dataclass(value) and not isinstance(value, type):
        return {entry.name: to_plain(getattr(value, entry.name)) for entry in fields(value)}
    if isinstance(value, dict):
        return {str(key): to_plain(item) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return [to_plain(item) for item in value]
    if value is None or isinstance(value, str | int | float | bool):
        return value
    raise TypeError(f"cannot save {type(value).__name__}")


def _is_union(kind: object) -> bool:
    return isinstance(kind, types.UnionType) or typing.get_origin(kind) is typing.Union


def from_plain(kind: object, value: object) -> object:
    """Build the type described by a type hint from its JSON value."""
    if isinstance(kind, TypeAliasType):
        return from_plain(kind.__value__, value)
    if kind is typing.Any or kind is None or kind is type(None):
        return value
    if isinstance(kind, type) and isinstance(value, kind):
        return value

    origin = typing.get_origin(kind)
    arguments = typing.get_args(kind)
    if _is_union(kind):
        if value is None and type(None) in arguments:
            return None
        for option in arguments:
            if option is type(None):
                continue
            try:
                return from_plain(option, value)
            except TypeError, ValueError:
                continue
        raise TypeError(f"value does not match {kind}")

    if origin is dict:
        if not isinstance(value, dict) or len(arguments) != 2:
            raise TypeError(f"value does not match {kind}")
        key_kind, item_kind = arguments
        return {from_plain(key_kind, key): from_plain(item_kind, item) for key, item in value.items()}
    if origin is list:
        if not isinstance(value, list) or len(arguments) != 1:
            raise TypeError(f"value does not match {kind}")
        (item_kind,) = arguments
        return [from_plain(item_kind, item) for item in value]
    if origin is tuple:
        if not isinstance(value, list) or not arguments:
            raise TypeError(f"value does not match {kind}")
        if len(arguments) == 2 and arguments[1] is Ellipsis:
            (item_kind,) = arguments[:1]
            return tuple(from_plain(item_kind, item) for item in value)
        if len(value) != len(arguments):
            raise TypeError(f"value does not match {kind}")
        return tuple(from_plain(item_kind, item) for item_kind, item in zip(arguments, value, strict=True))
    if origin is typing.Literal:
        return value

    if isinstance(kind, type) and is_dataclass(kind):
        if not isinstance(value, dict):
            raise TypeError(f"value does not match {kind.__name__}")
        hints = typing.get_type_hints(kind)
        values: dict[str, object] = {}
        for entry in fields(kind):
            if entry.name in value:
                values[entry.name] = from_plain(hints[entry.name], value[entry.name])
        return cast(typing.Callable[..., object], kind)(**values)

    if kind is int and isinstance(value, str):
        return int(value)
    if kind is float and isinstance(value, str | int):
        return float(value)
    if kind is str and not isinstance(value, str):
        return str(value)
    if kind in (str, int, float, bool):
        return value
    raise TypeError(f"cannot load {kind}")


def to_canonical_json(state: GameState) -> bytes:
    """Serialize a state without its immutable topology."""
    # The topology is large, so it is skipped before the conversion and not removed after it.
    plain = {entry.name: to_plain(getattr(state, entry.name)) for entry in fields(state) if entry.name != "topo"}
    # A setting without a value is left out, so that a new one does not change the hash of older saved games.
    plain["config"] = {key: value for key, value in cast(Json, plain["config"]).items() if value is not None}
    return json.dumps(plain, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def state_from_json(data: bytes, topo: Topology) -> GameState:
    """Restore a state and attach the topology supplied by its map, with the harbors of this game."""
    plain = cast(Json, json.loads(data))
    plain["topo"] = topo
    state = cast(GameState, from_plain(GameState, plain))
    state.topo = with_harbors(topo, state.board.harbors)
    return state


def state_hash(state: GameState) -> str:
    """Hash the canonical state text."""
    return hashlib.sha256(to_canonical_json(state)).hexdigest()


def event_to_plain(event: Event) -> Json:
    """Put an event's type and payload into JSON-shaped data."""
    return {"type": event.type, "payload": to_plain(event)}


def event_from_plain(data: Json) -> Event:
    """Restore the event class named by its type."""
    event_type = cast(str, data["type"])
    payload = cast(Json, data["payload"])
    return cast(Event, from_plain(EVENTS[event_type], payload))
