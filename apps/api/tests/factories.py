"""Test helpers for creating authenticated users."""
from typing import Any

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.user import User
from app.services.auth import issue_tokens


async def make_authed_user(
    db: AsyncSession,
    *,
    phone: str = "+14155550001",
    role: str = "customer",
    verified: bool = True,
) -> tuple[User, str]:
    """Create a user and return (user, access_token)."""
    user = await db.scalar(select(User).where(User.phone == phone))
    if user is None:
        user = User(phone=phone, role=role, is_verified=verified)
        db.add(user)
        await db.flush()
    else:
        user.role = role
        user.is_verified = verified
        await db.flush()

    tokens = await issue_tokens(db, user)
    await db.commit()
    return user, tokens.access_token


def auth_headers(token: str) -> dict[str, Any]:
    return {"Authorization": f"Bearer {token}"}


def with_auth(client: AsyncClient, token: str) -> AsyncClient:
    client.headers["Authorization"] = f"Bearer {token}"
    return client
