import asyncio
import warnings

from alembic import context
from sqlalchemy import Connection
from sqlalchemy.ext.asyncio import create_async_engine

from hexgame.db.database import is_sqlite, sqlite_engine
from hexgame.db.tables import Base

# SQLite cannot be asked about an index on a calculation. Indexes are not compared anyway.
warnings.filterwarnings("ignore", message="Skipped unsupported reflection of expression-based index")


def compared(item: object, name: str | None, kind: str, reflected: bool, other: object) -> bool:
    """Indexes and conditions are written only in the migrations. A table that only an older version used may stay."""
    return kind == "column" or (kind == "table" and not (reflected and other is None))


def run(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        compare_type=True,
        include_object=compared,
        transactional_ddl=True,  # SQLite can undo changes of tables too, as PostgreSQL
    )
    with context.begin_transaction():
        context.run_migrations()


async def main() -> None:
    url = context.config.attributes["url"]
    # Without the foreign keys, a step can build a table of SQLite again. Otherwise that would delete what points to it.
    engine = sqlite_engine(url, foreign_keys=False) if is_sqlite(url) else create_async_engine(url)
    async with engine.connect() as connection:
        await connection.run_sync(run)
        await connection.commit()
    await engine.dispose()


asyncio.run(main())
