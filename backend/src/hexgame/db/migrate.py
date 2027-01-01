"""Create and change the tables. The steps are in migrations/versions/ for PostgreSQL and in
migrations/versions_sqlite/ for SQLite."""

from alembic import command
from alembic.config import Config
from sqlalchemy import URL

from hexgame.db.database import is_sqlite


def _config(url: URL) -> Config:
    config = Config()
    config.set_main_option("script_location", "hexgame.db:migrations")
    if is_sqlite(url):  # PostgreSQL has the steps in versions/
        config.set_main_option("path_separator", "newline")  # the location has a colon of its own
        config.set_main_option("version_locations", "hexgame.db:migrations/versions_sqlite")
    config.attributes["url"] = url  # migrations/env.py reads it there
    return config


def migrate(url: URL) -> None:
    """Bring the tables to the newest version. Nothing happens if they have it already."""
    command.upgrade(_config(url), "head")


def check(url: URL) -> None:
    """Fail if the tables in the database differ from tables.py."""
    command.check(_config(url))
