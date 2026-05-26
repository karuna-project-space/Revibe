from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import create_access_token, create_refresh_token
from app.db.models.refresh_token import RefreshToken
from app.db.models.user import User
from app.schemas.auth import TokenPair


async def get_or_create_user(db: AsyncSession, phone: str) -> User:
    user = await db.scalar(select(User).where(User.phone == phone, User.deleted_at.is_(None)))
    if user is None:
        user = User(phone=phone, role="customer", is_verified=True)
        db.add(user)
        await db.flush()
    elif not user.is_verified:
        user.is_verified = True
        await db.flush()
    return user


async def issue_tokens(
    db: AsyncSession,
    user: User,
    *,
    device_label: str | None = None,
) -> TokenPair:
    access = create_access_token(user.id, user.role)
    refresh, jti = create_refresh_token(user.id)
    expires_at = datetime.now(UTC) + timedelta(days=settings.refresh_token_ttl_days)
    db.add(
        RefreshToken(
            user_id=user.id,
            jti=jti,
            expires_at=expires_at,
            device_label=device_label,
        )
    )
    await db.flush()
    return TokenPair(
        access_token=access,
        refresh_token=refresh,
        expires_in=settings.access_token_ttl_minutes * 60,
    )


async def rotate_refresh_token(
    db: AsyncSession, user_id: UUID, jti: str
) -> TokenPair:
    """Revoke the presented refresh token and issue a fresh pair."""
    existing = await db.scalar(
        select(RefreshToken).where(RefreshToken.jti == jti, RefreshToken.user_id == user_id)
    )
    if existing is None or existing.revoked_at is not None:
        raise PermissionError("refresh token revoked or unknown")
    if existing.expires_at <= datetime.now(UTC):
        raise PermissionError("refresh token expired")

    existing.revoked_at = datetime.now(UTC)
    user = await db.scalar(select(User).where(User.id == user_id, User.deleted_at.is_(None)))
    if user is None:
        raise PermissionError("user no longer exists")

    return await issue_tokens(db, user, device_label=existing.device_label)


async def revoke_refresh_token(db: AsyncSession, user_id: UUID, jti: str) -> None:
    token = await db.scalar(
        select(RefreshToken).where(RefreshToken.jti == jti, RefreshToken.user_id == user_id)
    )
    if token and token.revoked_at is None:
        token.revoked_at = datetime.now(UTC)
