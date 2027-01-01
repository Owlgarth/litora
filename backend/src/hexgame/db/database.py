"""The only place that opens connections to the database: PostgreSQL, or SQLite in one file.

SQLite has no row locks: `with_for_update` does nothing there. Instead, only one transaction runs at a time, so what
has been read cannot change before it is saved.
"""

from contextlib import AbstractAsyncContextManager
from pathlib import Path
from typing import Any

from sqlalchemy import URL, Connection, event, text
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from hexgame.db.tables import Base

WAIT_FOR_OTHERS_S = 30  # for another program that writes into the same SQLite file


def _lower(value: object) -> object:
    return value.lower() if isinstance(value, str) else value


def is_sqlite(url: URL) -> bool:
    return url.get_backend_name() == "sqlite"


def sqlite_engine(url: URL, *, foreign_keys: bool, **options: Any) -> AsyncEngine:
    """Every transaction takes the write lock of the file at its start, and keeps it until its end."""
    assert url.database
    Path(url.database).parent.mkdir(parents=True, exist_ok=True)
    engine = create_async_engine(url, connect_args={"timeout": WAIT_FOR_OTHERS_S}, hide_parameters=True, **options)

    @event.listens_for(engine.sync_engine, "connect")
    def prepare(connection: Any, record: object) -> None:
        # Otherwise the driver begins a transaction only at the first change, and not before what is read for it.
        connection.isolation_level = None
        # lower() of SQLite only knows the letters of English. Names are compared with it, also in an index: so
        # whoever else writes names into the file needs the same one.
        connection.create_function("lower", 1, _lower, deterministic=True)
        cursor = connection.cursor()
        cursor.execute("PRAGMA journal_mode = WAL")
        cursor.execute("PRAGMA synchronous = FULL")  # a saved move is still there after the power goes off
        cursor.execute(f"PRAGMA foreign_keys = {'ON' if foreign_keys else 'OFF'}")
        cursor.close()

    @event.listens_for(engine.sync_engine, "begin")
    def begin(connection: Connection) -> None:
        connection.exec_driver_sql("BEGIN IMMEDIATE")

    return engine


def insert_into(db: AsyncSession, table: type[Base]) -> postgresql.Insert | sqlite.Insert:
    """An insert that can say what to do when the row is there already. Each database has its own."""
    if db.get_bind().dialect.name == "sqlite":
        return sqlite.insert(table)
    return postgresql.insert(table)


class Database:
    def __init__(self, url: URL) -> None:
        # hide_parameters keeps names, cards and seeds out of the log when something fails.
        if is_sqlite(url):
            # One connection: the transactions of this server wait for each other in a line. So a transaction must
            # never open another one.
            self._engine = sqlite_engine(url, foreign_keys=True, pool_size=1, max_overflow=0)
        else:
            self._engine = create_async_engine(url, pool_size=10, pool_pre_ping=True, hide_parameters=True)
        # Without expire_on_commit=False, reading a row after saving would ask the database again and fail.
        self._sessions = async_sessionmaker(self._engine, expire_on_commit=False)

    def transaction(self) -> AbstractAsyncContextManager[AsyncSession]:
        """Everything inside is saved together at the end, or not at all if something fails."""
        return self._sessions.begin()

    async def is_ready(self) -> bool:
        """Whether the database answers and has its tables."""
        try:
            async with self._engine.connect() as connection:
                await connection.execute(text("SELECT version_num FROM alembic_version"))
        except Exception:
            # Whatever is wrong, the answer is the same: not ready.
            return False
        return True

    async def close(self) -> None:
        await self._engine.dispose()
