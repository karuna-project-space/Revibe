from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: str = Field(default="development")
    log_level: str = Field(default="info")

    # Database
    database_url: str = Field(
        default="postgresql+asyncpg://revibe:revibe_dev@localhost:5432/revibe"
    )

    # Redis
    redis_url: str = Field(default="redis://localhost:6379/0")

    # Search
    opensearch_url: str = Field(default="http://localhost:9200")

    # Auth
    jwt_secret: str = Field(default="dev-secret-change-me")
    jwt_algorithm: str = Field(default="HS256")
    access_token_ttl_minutes: int = Field(default=15)
    refresh_token_ttl_days: int = Field(default=30)
    # Dev-only OTP shortcut. When `environment == "development"`, typing this
    # code always verifies — saves digging through logs while testing. Must be
    # left unset (or non-"development") in production.
    dev_static_otp: str | None = Field(default="000000")

    # CORS
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3001",
            "http://localhost:3002",
            "http://localhost:8081",
        ]
    )

    # Local storage (dev)
    local_storage_dir: str = Field(default=".local-storage")
    local_storage_base_url: str = Field(default="http://localhost:8000/static")
    cloudfront_base_url: str | None = Field(default=None)

    # AI Assistant
    anthropic_api_key: str | None = Field(default=None)
    assistant_model: str = Field(default="claude-sonnet-4-6")
    assistant_max_steps: int = Field(default=8)

    # Observability
    sentry_dsn: str | None = Field(default=None)


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
