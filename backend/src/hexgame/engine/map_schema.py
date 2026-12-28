"""Check map files against their JSON Schema (BRD-20)."""

import json
import re
from importlib.resources import files
from typing import cast

from hexgame.engine.words import Json


def load_schema() -> Json:
    """The map schema, as it ships with the map files."""
    text = files("hexgame.engine.scenarios").joinpath("map.schema.json").read_text(encoding="utf-8")
    return cast(Json, json.loads(text))


def _kind(value: object) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, int):
        return "integer"
    if isinstance(value, float):
        return "number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, list):
        return "array"
    return "object"


def _check(value: object, schema: Json, path: str, problems: list[str]) -> None:
    """Check one value against one schema node and collect every problem."""
    expected = schema.get("type")
    if expected is not None:
        kinds = [expected] if isinstance(expected, str) else cast(list[str], expected)
        if _kind(value) not in kinds:
            problems.append(f"{path} is {_kind(value)}, not {' or '.join(kinds)}")
            return
    if "enum" in schema and value not in cast(list[object], schema["enum"]):
        problems.append(f"{path} is {value!r}, not one of {schema['enum']}")
    if isinstance(value, str):
        if len(value) < cast(int, schema.get("minLength", 0)):
            problems.append(f"{path} is shorter than {schema['minLength']} letters")
        if "pattern" in schema and re.search(cast(str, schema["pattern"]), value) is None:
            problems.append(f"{path} does not match {schema['pattern']}")
    if isinstance(value, int) and not isinstance(value, bool):
        if value < cast(int, schema.get("minimum", value)):
            problems.append(f"{path} is {value}, less than {schema['minimum']}")
        if value > cast(int, schema.get("maximum", value)):
            problems.append(f"{path} is {value}, more than {schema['maximum']}")
    if isinstance(value, list):
        if len(value) < cast(int, schema.get("minItems", 0)):
            problems.append(f"{path} has fewer than {schema['minItems']} entries")
        item_schema = schema.get("items")
        if isinstance(item_schema, dict):
            for number, item in enumerate(value):
                _check(item, cast(Json, item_schema), f"{path}[{number}]", problems)
    if isinstance(value, dict):
        for name in cast(list[str], schema.get("required", [])):
            if name not in value:
                problems.append(f"{path} has no {name}")
        properties = cast(dict[str, Json], schema.get("properties", {}))
        extra = schema.get("additionalProperties")
        for name, item in value.items():
            if name in properties:
                _check(item, properties[name], f"{path}.{name}", problems)
            elif extra is False:
                problems.append(f"{path}.{name} is not part of the map format")
            elif isinstance(extra, dict):
                _check(item, cast(Json, extra), f"{path}.{name}", problems)
        if "propertyNames" in schema:
            for name in value:
                _check(name, cast(Json, schema["propertyNames"]), f"{path}.{name} (name)", problems)


def validate_map(data: Json) -> None:
    """BRD-20: a map file that does not follow its schema cannot be played."""
    problems: list[str] = []
    _check(data, load_schema(), "map", problems)
    if problems:
        raise ValueError(f"the map file is not valid: {'; '.join(problems)}")
