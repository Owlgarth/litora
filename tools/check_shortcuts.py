"""Find places where a check was switched off instead of fixing the problem, and test files that nobody asked for."""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent
SWITCHED_OFF = re.compile(
    r"type:\s*ignore|#\s*noqa|eslint-disable|@ts-(ignore|expect-error|nocheck)|prettier-ignore|fmt:\s*(off|skip)"
)
TEST_FILE = re.compile(r"^(test_.*|.*_test|conftest)\.py$|\.(test|spec)\.[jt]sx?$")
CODE = {".py", ".ts", ".tsx", ".js", ".mjs", ".css"}
SKIP = {"node_modules", ".venv", "dist", "generated", "tmp", "__pycache__"}
# A path is added here only by the plan, together with the reason.
ALLOWED: set[str] = set()


def main() -> int:
    problems = []
    for part in ("backend", "frontend"):
        for file in sorted((ROOT / part).rglob("*")):
            path = file.relative_to(ROOT)
            if file.suffix not in CODE or SKIP & set(path.parts) or str(path) in ALLOWED:
                continue
            if TEST_FILE.search(file.name):
                problems.append(f"{path}: test files are not part of the plan")
            for number, line in enumerate(file.read_text(encoding="utf-8").splitlines(), start=1):
                if SWITCHED_OFF.search(line):
                    problems.append(f"{path}:{number} switches a check off")
    print("\n".join(problems) if problems else "shortcuts: none found")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
