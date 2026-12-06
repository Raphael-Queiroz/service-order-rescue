from functools import lru_cache
from typing import Annotated

from fastapi import Depends
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuration read from environment variables."""

    model_config = SettingsConfigDict(hide_input_in_errors=True)
    database_url: str
    session_secret: SecretStr = Field(min_length=32)
    max_orders: int = Field(default=50, ge=0)
    max_photos: int = Field(default=20, ge=0)
    rate_limit_enabled: bool = True
    cookie_secure: bool = False
    trust_proxy: bool = False
    allowed_origins: str = ""
    seed_on_empty: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()


Config = Annotated[Settings, Depends(get_settings)]
