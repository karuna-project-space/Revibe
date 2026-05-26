import secrets
from dataclasses import dataclass

from redis.asyncio import Redis

from app.core.config import settings
from app.core.security import hash_secret, verify_secret

OTP_TTL_SECONDS = 5 * 60
OTP_MAX_ATTEMPTS = 5
OTP_RESEND_COOLDOWN_SECONDS = 30


class OTPError(Exception):
    """Base class for OTP-related errors."""


class OTPCooldown(OTPError):
    pass


class OTPExpired(OTPError):
    pass


class OTPInvalid(OTPError):
    pass


class OTPLocked(OTPError):
    pass


def _code_key(phone: str) -> str:
    return f"otp:code:{phone}"


def _attempts_key(phone: str) -> str:
    return f"otp:attempts:{phone}"


def _cooldown_key(phone: str) -> str:
    return f"otp:cooldown:{phone}"


@dataclass
class IssuedOTP:
    code: str
    ttl_seconds: int


async def issue_otp(redis: Redis, phone: str) -> IssuedOTP:
    if await redis.exists(_cooldown_key(phone)):
        raise OTPCooldown("OTP recently sent; wait before requesting again")

    code = f"{secrets.randbelow(1_000_000):06d}"
    pipe = redis.pipeline()
    pipe.set(_code_key(phone), hash_secret(code), ex=OTP_TTL_SECONDS)
    pipe.delete(_attempts_key(phone))
    pipe.set(_cooldown_key(phone), "1", ex=OTP_RESEND_COOLDOWN_SECONDS)
    await pipe.execute()
    return IssuedOTP(code=code, ttl_seconds=OTP_TTL_SECONDS)


async def verify_otp(redis: Redis, phone: str, code: str) -> None:
    # Dev-only static OTP escape hatch: when `ENVIRONMENT=development` and
    # `DEV_STATIC_OTP` is set, that exact code always verifies for any phone
    # that has had an OTP issued (so we still need a request first).
    if (
        settings.environment == "development"
        and settings.dev_static_otp
        and code == settings.dev_static_otp
        and await redis.exists(_code_key(phone))
    ):
        await redis.delete(_code_key(phone), _attempts_key(phone))
        return

    hashed = await redis.get(_code_key(phone))
    if hashed is None:
        raise OTPExpired("OTP expired or never issued")

    attempts = await redis.incr(_attempts_key(phone))
    if attempts == 1:
        await redis.expire(_attempts_key(phone), OTP_TTL_SECONDS)
    if attempts > OTP_MAX_ATTEMPTS:
        await redis.delete(_code_key(phone))
        raise OTPLocked("Too many attempts; request a new OTP")

    if not verify_secret(code, hashed):
        raise OTPInvalid("Incorrect OTP")

    await redis.delete(_code_key(phone), _attempts_key(phone))
