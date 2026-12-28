"""Compare the English names in the client with the glossary of the rules."""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent
GLOSSARY = ROOT / "docs" / "rules" / "00-glossary.md"
NAMES = ROOT / "frontend" / "src" / "i18n" / "en" / "names.json"

Group = dict[str, object]


def tables(text: str) -> dict[int, list[list[str]]]:
    """The rows of the tables in each numbered section, with the header first."""
    found: dict[int, list[list[str]]] = {}
    section = 0
    for line in text.splitlines():
        if heading := re.match(r"## (\d+)\.", line):
            section = int(heading[1])
        elif line.startswith("|") and not line.startswith("|---"):
            found.setdefault(section, []).append([cell.strip() for cell in line.strip("|").split("|")])
    return found


def code(cell: str) -> str:
    match = re.search(r"`([a-z_0-9]+)`", cell)
    return match[1] if match else ""


def plain(cell: str) -> str:
    return re.sub(r"\s*\(.*?\)", "", cell).strip()


def pairs(rows: list[list[str]], name: int = 0, word: int = 1) -> Group:
    return {code(row[word]): plain(row[name]) for row in rows[1:] if code(row[word])}


def expected() -> dict[str, Group]:
    rows = tables(GLOSSARY.read_text(encoding="utf-8"))
    pieces = pairs(rows[3])
    pieces["knight"] = "Warden"
    pieces["metropolis"] = "Capital"
    row = {code(r[1]): r[0] for r in rows[3][1:]}
    levels = [part.strip() for part in row["knight"].split(":")[1].split(",")]
    pieces |= {f"knight_{number}": level for number, level in enumerate(levels, start=1)}
    owners = [part.strip() for part in row["metropolis"].split(":")[1].split(",")]
    tracks = [code(cell) for cell in rows[5][0][1:]]
    pieces |= {f"metropolis_{track}": f"{owner} Capital" for track, owner in zip(tracks, owners, strict=True)}
    return {
        "board": pairs(rows[1]),
        "terrain": pairs(rows[2]),
        "resource": pairs(rows[2], 2, 3),
        "commodity": pairs(rows[2], 4, 5),
        "piece": pieces,
        "dice": pairs(rows[4]),
        "track": {code(cell): plain(cell) for cell in rows[5][0][1:]},
        "level": {track: {r[0]: r[i] for r in rows[5][1:]} for i, track in enumerate(tracks, start=1)},
        "card": pairs(rows[6], 1, 2),
        "map": {word: {"name": name} for word, name in pairs(rows[8]).items()},
    }


def flat(group: object, path: str = "") -> dict[str, object]:
    if not isinstance(group, dict):
        return {path: group}
    found: dict[str, object] = {}
    for key, value in group.items():
        found |= flat(value, f"{path}.{key}" if path else str(key))
    return found


def main() -> int:
    want = flat(expected())
    have = flat(json.loads(NAMES.read_text(encoding="utf-8")))
    problems = [f"{key}: is missing, should be {want[key]!r}" for key in want if key not in have]
    problems += [f"{key}: not in the glossary" for key in have if key not in want]
    problems += [
        f"{key}: is {have[key]!r}, should be {want[key]!r}" for key in want if have.get(key, want[key]) != want[key]
    ]
    print("\n".join(problems) if problems else f"names: {len(want)} of {len(want)} correct")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
