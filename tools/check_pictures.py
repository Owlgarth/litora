"""Every kind of progress card has a picture of its own in the client, with the colour of its deck."""

import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).parent.parent
RULES = ROOT / "docs" / "rules" / "05-progress-cards.md"
PICTURES = ROOT / "frontend" / "src" / "art" / "cardPictures.tsx"
DECKS = {"Scholarship": "SCIENCE", "Commerce": "TRADE", "Statecraft": "POLITICS"}


def expected() -> dict[str, str]:
    """The deck of each kind, from the headings of the rules."""
    found: dict[str, str] = {}
    deck = ""
    for line in RULES.read_text(encoding="utf-8").splitlines():
        if heading := re.match(r"## \d+\. (\w+) deck", line):
            deck = DECKS[heading[1]]
        elif card := re.match(r"### .+: `(\w+)` \(\d+\)", line):
            found[card[1]] = deck
    return found


def drawn() -> list[tuple[str, str, str]]:
    """Deck, kind and drawing of each picture."""
    text = PICTURES.read_text(encoding="utf-8")
    found: list[tuple[str, str, str]] = []
    for deck, body in re.findall(r"^const ([A-Z]+) = \{\n(.*?)^\}", text, re.M | re.S):
        found += [
            (deck, kind, " ".join(drawing.split()))
            for kind, drawing in re.findall(r"^  (\w+): (.*?),\n(?=  \w+: |\Z)", body, re.M | re.S)
        ]
    return found


def main() -> int:
    want, have = expected(), drawn()
    decks = {kind: deck for deck, kind, _ in have}
    times = Counter(drawing for _, _, drawing in have)
    problems = [f"{kind}: has no picture" for kind in want if kind not in decks]
    problems += [f"{kind}: is not a progress card" for kind in decks if kind not in want]
    problems += [
        f"{kind}: is in {decks[kind]}, should be in {want[kind]}"
        for kind in want
        if decks.get(kind, want[kind]) != want[kind]
    ]
    problems += [f"{kind}: has the same picture as another card" for _, kind, drawing in have if times[drawing] > 1]
    if not want:
        problems.append("no progress cards found in the rules")
    print("\n".join(problems) if problems else f"pictures: {len(have)} of {len(want)} progress cards have their own")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
