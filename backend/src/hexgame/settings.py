from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings
from sqlalchemy import URL


class Settings(BaseSettings):
    log_level: str = "INFO"
    test_tools: bool = False
    bot_min_think_ms: int = 700
    bot_max_think_ms: int = 1800
    sqlite_file: str = ""  # the full path. The whole database in this one file, in place of PostgreSQL
    postgres_host: str = "localhost"
    postgres_port: int = 5433
    postgres_db: str = "hexgame"
    postgres_user: str = "hexgame"
    postgres_password: str = "hexgame"

    # AI bots live in a service of their own. Without its address, there are none. See services/ai.py
    ai_bots_url: str = ""
    ai_bots_key: SecretStr = SecretStr("")
    ai_bots_timeout_s: float = 60  # for one command
    ai_bots_check_again_s: float = 30  # whether it is back

    @property
    def database_url(self) -> URL:
        """The address of the database: the SQLite file, or PostgreSQL without one."""
        if self.sqlite_file:
            return URL.create("sqlite+aiosqlite", database=self.sqlite_file)
        return URL.create(
            "postgresql+asyncpg",
            username=self.postgres_user,
            password=self.postgres_password,
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
