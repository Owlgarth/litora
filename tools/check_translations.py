"""Compare all languages of the client with English: the same texts, the same values in them, and all plural forms."""

import json
import re
import sys
from pathlib import Path

TEXTS = Path(__file__).parent.parent / "frontend" / "src" / "i18n"
SOURCE = "en"
# The forms that numbers need, as Intl.PluralRules names them. A new language needs a line here.
FORMS = {
    "en": {"one", "other"},
    "pl": {"one", "few", "many", "other"},
    "uk": {"one", "few", "many", "other"},
}
ZERO = "zero"  # i18next has it for every language. It is never needed

Texts = dict[str, str]


def flat(group: dict[str, object], path: str) -> Texts:
    found: Texts = {}
    for key, value in group.items():
        name = f"{path}.{key}"
        found |= flat(value, name) if isinstance(value, dict) else {name: str(value)}
    return found


def read(language: str) -> Texts:
    found: Texts = {}
    for file in sorted((TEXTS / language).glob("*.json")):
        found |= flat(json.loads(file.read_text(encoding="utf-8")), file.stem)
    return found


def entries(texts: Texts, language: str) -> dict[str, Texts]:
    """The forms of each text by its key without the ending. A text without forms has only the form ''."""
    found: dict[str, Texts] = {}
    for key, text in texts.items():
        base, _, form = key.rpartition("_")
        # "privacy_other" next to "privacy" is a text of its own, not a form.
        plural = form in FORMS[language] | {ZERO} and f"{base}_other" in texts and base not in texts
        found.setdefault(base if plural else key, {})[form if plural else ""] = text
    return found


def values(text: str) -> set[str]:
    """The names in {{name}} or {{name, format}}, and the tags such as <b>."""
    return set(re.findall(r"\{\{\s*(\w+)", text)) | set(re.findall(r"</?\w+>", text))


def problems_of(language: str) -> list[str]:
    source, own = entries(read(SOURCE), SOURCE), entries(read(language), language)
    problems = [f"{key}: is missing" for key in source if key not in own]
    problems += [f"{key}: does not exist in English" for key in own if key not in source]
    for key, forms in own.items():
        problems += [f"{key}: is empty" for text in forms.values() if not text.strip()]
        if "" not in forms:
            problems += [f"{key}: the form _{form} is missing" for form in sorted(FORMS[language] - forms.keys())]
        if key not in source:
            continue
        # A form can leave out the number ("The Raiders are here"), but nothing else.
        want = set().union(*map(values, source[key].values()))
        for form, text in forms.items():
            may_miss = {"count"} if form else set()
            if (missing := want - values(text) - may_miss) or (more := values(text) - want):
                what = f"{', '.join(sorted(missing))} is missing" if missing else f"{', '.join(sorted(more))} is unknown"
                problems.append(f"{key}{form and '_' + form}: {what}")
        if "" not in forms and "count" not in want:
            problems.append(f"{key}: has plural forms, but no count")
    return [f"{language} {problem}" for problem in problems]


def main() -> int:
    languages = sorted(folder.name for folder in TEXTS.iterdir() if folder.is_dir())
    if unknown := [language for language in languages if language not in FORMS]:
        print(f"FORMS has no line for: {', '.join(unknown)}")
        return 1
    problems = [problem for language in languages for problem in problems_of(language)]
    number = len(entries(read(SOURCE), SOURCE))
    print("\n".join(problems) if problems else f"translations: {number} texts in {', '.join(languages)}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
