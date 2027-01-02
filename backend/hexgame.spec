# How PyInstaller packs the server into one folder. tools/package.py calls it, after it has built the page.
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

page = Path(SPECPATH).parent / "tmp" / "page-package"

analysis = Analysis(
    ["src/hexgame/__main__.py"],
    datas=[
        *collect_data_files("hexgame"),  # the maps
        # The steps of the database are read as files, not imported.
        *collect_data_files("hexgame.db.migrations", include_py_files=True, excludes=["**/__pycache__"]),
        (str(page), "hexgame/page"),
    ],
    # Loaded by their names while running, so PyInstaller does not find them in the code.
    hiddenimports=[*collect_submodules("hexgame"), *collect_submodules("uvicorn"), "aiosqlite"],
    # Only for development, or for PostgreSQL. The installed version has SQLite.
    excludes=["mypy", "ast_serialize", "watchfiles", "yaml", "asyncpg"],
)
program = EXE(PYZ(analysis.pure), analysis.scripts, exclude_binaries=True, name="hexgame", console=True)
COLLECT(program, analysis.binaries, analysis.datas, name="hexgame")
