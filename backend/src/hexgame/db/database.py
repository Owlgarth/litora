"""The only place that opens connections to the database."""

from contextlib import AbstractAsyncContextManager

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine


class Database:
    def __init__(self, url: str) -> None:
        # hide_parameters keeps names, cards and seeds out of the log when something fails.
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
