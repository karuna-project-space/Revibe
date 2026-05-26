from uuid import UUID

import jwt
from fastapi import APIRouter, HTTPException, status

from app.api.deps import DbSession, RedisClient
from app.core.security import decode_token
from app.schemas.auth import (
    OTPRequestIn,
    OTPRequestOut,
    OTPVerifyIn,
    RefreshIn,
    TokenPair,
)
from app.services.auth import (
    get_or_create_user,
    issue_tokens,
    revoke_refresh_token,
    rotate_refresh_token,
)
from app.services.otp import (
    OTP_TTL_SECONDS,
    OTPCooldown,
    OTPError,
    OTPExpired,
    OTPInvalid,
    OTPLocked,
    issue_otp,
    verify_otp,
)
from app.services import sms

router = APIRouter()


@router.post("/otp/request", response_model=OTPRequestOut)
async def request_otp(payload: OTPRequestIn, redis: RedisClient) -> OTPRequestOut:
    try:
        issued = await issue_otp(redis, payload.phone)
    except OTPCooldown as e:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, str(e)) from None

    await sms.get_sms_provider().send_otp(payload.phone, issued.code)
    return OTPRequestOut(expires_in=issued.ttl_seconds)


@router.post("/otp/verify", response_model=TokenPair)
async def verify(payload: OTPVerifyIn, db: DbSession, redis: RedisClient) -> TokenPair:
    try:
        await verify_otp(redis, payload.phone, payload.code)
    except OTPExpired as e:
        raise HTTPException(status.HTTP_410_GONE, str(e)) from None
    except OTPLocked as e:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, str(e)) from None
    except OTPInvalid as e:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(e)) from None
    except OTPError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None

    user = await get_or_create_user(db, payload.phone)
    tokens = await issue_tokens(db, user, device_label=payload.device_label)
    await db.commit()
    return tokens


@router.post("/refresh", response_model=TokenPair)
async def refresh(payload: RefreshIn, db: DbSession) -> TokenPair:
    try:
        decoded = decode_token(payload.refresh_token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh token expired") from None
    except jwt.InvalidTokenError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid refresh token") from None

    if decoded.get("type") != "refresh":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong token type")

    try:
        tokens = await rotate_refresh_token(db, UUID(decoded["sub"]), decoded["jti"])
    except PermissionError as e:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(e)) from None

    await db.commit()
    return tokens


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(payload: RefreshIn, db: DbSession) -> None:
    try:
        decoded = decode_token(payload.refresh_token)
    except jwt.InvalidTokenError:
        return  # idempotent

    if decoded.get("type") == "refresh":
        await revoke_refresh_token(db, UUID(decoded["sub"]), decoded["jti"])
        await db.commit()


# Helper for dev/integration tests — explicitly disabled in production
@router.get("/_debug/otp/{phone}", include_in_schema=False)
async def _debug_peek_otp(phone: str, redis: RedisClient) -> dict[str, str]:
    from app.core.config import settings as _settings

    if _settings.environment == "production":
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    exists = await redis.exists(f"otp:code:{phone}")
    return {"otp_present": "1" if exists else "0", "ttl_seconds": str(OTP_TTL_SECONDS)}
