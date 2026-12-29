"""List the rules in docs/rules/ that no worked example mentions, so that nothing is forgotten."""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent
RULE = re.compile(r"\*\*([A-Z]{2,3}-\d+[a-z]?)[^*]*\*\*")
USED = re.compile(r"[A-Z]{2,3}-\d+[a-z]?|[a-z]+(?:_[a-z]+)+")
CARD = re.compile(r"^### .*: `([a-z_]+)`", re.MULTILINE)
# Proved in another way.
FOUNDATION = "the shape of the map, new boards and saving: ./dev.sh proof foundation"
DATA = "a number or a list that the examples and the random games use everywhere"
WORDS = "says how something is written or shown, not what happens"
ELSEWHERE = {
    **dict.fromkeys(["BRD-01", "BRD-02", "BRD-04", "BRD-05", "BRD-06", "BRD-03"], FOUNDATION),
    **dict.fromkeys(["BRD-11", "BRD-12", "BRD-13", "BRD-14", "BRD-20", "BRD-21", "BRD-22", "ROB-11"], FOUNDATION),
    **dict.fromkeys(["SET-01", "SET-02", "SEA-01", "SEA-02", "SEA-34", "SEA-41"], FOUNDATION),
    **dict.fromkeys(["BRD-08", "BRD-09", "BRD-10", "BRD-15", "BRD-16", "SEA-32", "SEA-40"], "replaced or retired"),
    **dict.fromkeys([f"CMP-{number:02}" for number in range(1, 37)], DATA),
    **dict.fromkeys(["BLD-04", "PC-09"], DATA),
    **dict.fromkeys(["BLD-15", "DIC-08"], WORDS),
    **dict.fromkeys(["BRD-07", "CMP-03", "VP-12"], "the server and the browser: phases 10 to 14"),
}


def main() -> int:
    rules: dict[str, str] = {}
    for file in sorted((ROOT / "docs" / "rules").glob("0[1-9]*.md")):
        text = file.read_text(encoding="utf-8")
        for match in RULE.finditer(text):
            rules.setdefault(match[1], file.name)
        rules |= dict.fromkeys(CARD.findall(text), file.name)
    used: set[str] = set()
    for file in sorted((ROOT / "examples").glob("*.yaml")):
        for line in file.read_text(encoding="utf-8").splitlines():
            if re.match(r"\s*(- id:|also:)", line):
                used |= set(USED.findall(line))
    missing = [rule for rule in rules if rule not in used and rule not in ELSEWHERE]
    for rule in missing:
        print(f"{rule}: no example ({rules[rule]})")
    print(f"rules: {len(rules) - len(missing)} of {len(rules)} are covered")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
