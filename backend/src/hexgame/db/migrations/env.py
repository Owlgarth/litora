import asyncio

from alembic import context
from sqlalchemy import Connection
from sqlalchemy.ext.asyncio import create_async_engine

from hexgame.db.tables import Base


def compared(item: object, name: str | None, kind: str, reflected: bool, other: object) -> bool:
    """Indexes and conditions are written only in the migrations. A table that only an older version used may stay."""
    return kind == "column" or (kind == "table" and not (reflected and other is None))


def run(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=Base.metadata, compare_type=True, include_object=compared)
    with context.begin_transaction():
        context.run_migrations()


async def main() -> None:
    engine = create_async_engine(context.config.attributes["url"])
    async with engine.connect() as connection:
        await connection.run_sync(run)
        await connection.commit()
    await engine.dispose()


asyncio.run(main())
