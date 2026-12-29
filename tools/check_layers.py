"""Check which part of the server uses which other part. The game engine has to stay free of everything else."""

import ast
import sys
from pathlib import Path

SOURCE = Path(__file__).parent.parent / "backend" / "src" / "hexgame"
PARTS = ("engine", "bots", "db", "services", "api", "cli")

# What each part may use of the others.
MAY_USE = {
    "engine": set(),
    "bots": {"engine"},
    "db": set(),
    "services": {"engine", "bots", "db"},
    "api": {"engine", "db", "services"},
    "cli": {"engine", "bots", "db", "services", "api"},
}
# The engine gives the same result every time: no clock, no chance of its own, no files or network while playing.
NOT_IN_ENGINE = {"asyncio", "datetime", "os", "random", "secrets", "socket", "subprocess", "threading", "time", "uuid"}
STANDARD_LIBRARY_ONLY = {"engine", "bots"}


def imports(tree: ast.AST) -> list[tuple[int, str]]:
    found: list[tuple[int, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found += [(node.lineno, alias.name) for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            if node.level:
                found.append((node.lineno, "." * node.level + (node.module or "")))
            else:
                found += [(node.lineno, f"{node.module}.{alias.name}") for alias in node.names]
    return found


def problem(part: str, in_testkit: bool, name: str) -> str | None:
    if name.startswith("."):
        return "write the full name, starting with hexgame"
    words = name.split(".")
    if words[0] != "hexgame":
        if part in STANDARD_LIBRARY_ONLY and words[0] not in sys.stdlib_module_names:
            return f"{part} may use only the standard library"
        if part == "engine" and words[0] in NOT_IN_ENGINE:
            return "the engine must not use the clock, chance, the system or the network"
        return None
    other = words[1] if len(words) > 1 else ""
    if part == "engine" and words[1:3] == ["engine", "testkit"] and not in_testkit:
        return "the engine must not use its testkit"
    if other in PARTS and other != part and other not in MAY_USE[part]:
        return f"{part} must not use {other}"
    if other == "settings" and part in STANDARD_LIBRARY_ONLY:
        return f"{part} must not read settings"
    return None


def main() -> int:
    files = sorted(SOURCE.rglob("*.py"))
    problems = []
    for file in files:
        path = file.relative_to(SOURCE)
        if path.parts[0] not in PARTS:
            continue
        for line, name in imports(ast.parse(file.read_text(encoding="utf-8"))):
            text = problem(path.parts[0], "testkit" in path.parts, name)
            if text:
                problems.append(f"backend/src/hexgame/{path}:{line} imports {name}: {text}")
    missing = [part for part in PARTS if not (SOURCE / part / "__init__.py").is_file()]
    problems += [f"backend/src/hexgame/{part}/__init__.py is missing" for part in missing]
    print("\n".join(problems) if problems else f"layers: {len(PARTS)} parts, 0 problems")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
