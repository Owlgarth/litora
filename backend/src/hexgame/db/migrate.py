"""Create and change the tables. The steps are in migrations/versions/."""

from alembic import command
from alembic.config import Config


def _config(url: str) -> Config:
    config = Config()
    config.set_main_option("script_location", "hexgame.db:migrations")
    config.attributes["url"] = url  # migrations/env.py reads it there
    return config


def migrate(url: str) -> None:
    """Bring the tables to the newest version. Nothing happens if they have it already."""
    command.upgrade(_config(url), "head")


def check(url: str) -> None:
    """Fail if the tables in the database differ from tables.py."""
    command.check(_config(url))
