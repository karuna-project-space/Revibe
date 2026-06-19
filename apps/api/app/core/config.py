import logging
import secrets
from functools import lru_cache

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Per-process random fallback for development. Long enough to silence PyJWT's
# `InsecureKeyLengthWarning` (≥32 bytes) and impossible to guess. In
# production the env var MUST be set explicitly — see Settings._validate.
_DEFAULT_JWT_SECRET = secrets.token_urlsafe(48)
_log = logging.getLogger(__name__)
# Sentinel matching the legacy placeholder so existing .env files that still
# carry it are flagged loudly rather than silently used.
_INSECURE_JWT_DEFAULTS = {"dev-secret-change-me", "change-me", "secret"}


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
    # NOTE: must be set explicitly via env var in production — see _validate.
    # The development default is a random per-process value (regenerated on
    # restart) so it's never a guessable string, but tokens won't survive a
    # reboot. Set JWT_SECRET in .env to pin it across restarts.
    jwt_secret: str = Field(default_factory=lambda: _DEFAULT_JWT_SECRET)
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

    @model_validator(mode="after")
    def _validate(self) -> "Settings":
        """Hard guards that fire at startup, not at first request."""
        is_prod = self.environment == "production"

        # JWT secret: in production must be set, non-default, and ≥ 32 bytes.
        if is_prod:
            if (
                self.jwt_secret in _INSECURE_JWT_DEFAULTS
                or self.jwt_secret == _DEFAULT_JWT_SECRET
            ):
                raise ValueError(
                    "JWT_SECRET must be set in production "
                    "(refusing to start with a generated / placeholder secret)"
                )
            if len(self.jwt_secret.encode("utf-8")) < 32:
                raise ValueError(
                    "JWT_SECRET must be at least 32 bytes in production "
                    f"(got {len(self.jwt_secret.encode('utf-8'))})"
                )
            # Dev-only OTP shortcut must NEVER be active in production.
            if self.dev_static_otp:
                raise ValueError(
                    "DEV_STATIC_OTP must be unset in production"
                )
        else:
            # Non-prod: warn if someone is still using the historical placeholder.
            if self.jwt_secret in _INSECURE_JWT_DEFAULTS:
                _log.warning(
                    "JWT_SECRET is set to a known placeholder (%r). Replace it "
                    "before any non-development deploy.",
                    self.jwt_secret,
                )
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
