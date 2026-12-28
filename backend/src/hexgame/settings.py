from functools import lru_cache

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    log_level: str = "INFO"
    test_tools: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()
