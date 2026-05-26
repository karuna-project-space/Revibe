import hmac
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from typing import Any
from uuid import UUID, uuid4

import jwt

from app.core.config import settings


def hash_secret(secret: str) -> str:
    """Keyed HMAC-SHA256 over ``secret`` using the app JWT secret.

    Sized for short-lived, low-entropy values like 6-digit OTP codes — the real
    defenses are TTL + max-attempts in Redis, not bcrypt cost. Constant-time
    compare via :func:`verify_secret`.
    """
    key = settings.jwt_secret.encode("utf-8")
    return hmac.new(key, secret.encode("utf-8"), sha256).hexdigest()


def verify_secret(secret: str, hashed: str) -> bool:
    return hmac.compare_digest(hash_secret(secret), hashed)


def _encode(payload: dict[str, Any], expires_delta: timedelta) -> str:
    now = datetime.now(UTC)
    to_encode = {
        **payload,
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
        "jti": str(uuid4()),
    }
    return jwt.encode(to_encode, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def create_access_token(user_id: UUID, role: str) -> str:
    return _encode(
        {"sub": str(user_id), "role": role, "type": "access"},
        timedelta(minutes=settings.access_token_ttl_minutes),
    )


def create_refresh_token(user_id: UUID) -> tuple[str, str]:
    """Returns (token, jti). Persist the jti so we can revoke."""
    now = datetime.now(UTC)
    jti = str(uuid4())
    token = jwt.encode(
        {
            "sub": str(user_id),
            "type": "refresh",
            "iat": int(now.timestamp()),
            "exp": int(
                (now + timedelta(days=settings.refresh_token_ttl_days)).timestamp()
            ),
            "jti": jti,
        },
        settings.jwt_secret,
        algorithm=settings.jwt_algorithm,
    )
    return token, jti


def decode_token(token: str) -> dict[str, Any]:
    return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
