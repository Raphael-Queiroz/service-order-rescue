from functools import lru_cache

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Configuration read from environment variables."""

    database_url: str
    seed_on_empty: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()
