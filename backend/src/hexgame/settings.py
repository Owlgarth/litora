from functools import lru_cache
from urllib.parse import quote

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    log_level: str = "INFO"
    test_tools: bool = False
    bot_min_think_ms: int = 700
    bot_max_think_ms: int = 1800
    postgres_host: str = "localhost"
    postgres_port: int = 5433
    postgres_db: str = "hexgame"
    postgres_user: str = "hexgame"
    postgres_password: str = "hexgame"

    @property
    def database_url(self) -> str:
        """The address of the database. Special characters in the password are written so that they do not break it."""
        user, password = quote(self.postgres_user, safe=""), quote(self.postgres_password, safe="")
        return f"postgresql+asyncpg://{user}:{password}@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"


@lru_cache
def get_settings() -> Settings:
    return Settings()
