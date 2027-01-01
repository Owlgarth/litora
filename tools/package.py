"""Build the program that the installed version starts: the server with its Python, its libraries and the built page,
in one folder that needs nothing else. Each system builds its own; none can be built for another one."""

import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "tmp" / "page-package"  # hexgame.spec takes it from here
PROGRAM = ROOT / "tmp" / "package" / "hexgame"  # the folder
EXECUTABLE = PROGRAM / ("hexgame.exe" if sys.platform == "win32" else "hexgame")


def main() -> int:
    pnpm = shutil.which("pnpm")  # on Windows it is pnpm.cmd
    if pnpm is None:
        print("pnpm is not installed", file=sys.stderr)
        return 1
    page = [pnpm, "exec", "vite", "build", "--outDir", str(PAGE), "--emptyOutDir", "--logLevel", "warn"]
    subprocess.run(page, cwd=ROOT / "frontend", check=True)
    pack = [sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", "--log-level", "WARN"]
    folders = ["--distpath", str(PROGRAM.parent), "--workpath", str(ROOT / "tmp" / "package-work")]
    subprocess.run([*pack, *folders, "hexgame.spec"], cwd=ROOT / "backend", check=True)
    size = sum(file.stat().st_size for file in PROGRAM.rglob("*") if file.is_file() and not file.is_symlink())
    print(f"package: {EXECUTABLE} ({size / 1_000_000:.0f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
