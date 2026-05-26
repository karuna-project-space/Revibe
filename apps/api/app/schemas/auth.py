import re
from typing import Annotated

from pydantic import BaseModel, Field, field_validator

PHONE_REGEX = re.compile(r"^\+[1-9]\d{6,14}$")  # E.164


def _normalize_phone(value: str) -> str:
    cleaned = value.strip().replace(" ", "").replace("-", "")
    if not PHONE_REGEX.match(cleaned):
        raise ValueError("phone must be E.164 format, e.g. +14155552671")
    return cleaned


Phone = Annotated[str, Field(min_length=8, max_length=20)]


class OTPRequestIn(BaseModel):
    phone: Phone

    @field_validator("phone")
    @classmethod
    def _phone(cls, v: str) -> str:
        return _normalize_phone(v)


class OTPRequestOut(BaseModel):
    expires_in: int


class OTPVerifyIn(BaseModel):
    phone: Phone
    code: Annotated[str, Field(pattern=r"^\d{6}$")]
    device_label: str | None = None

    @field_validator("phone")
    @classmethod
    def _phone(cls, v: str) -> str:
        return _normalize_phone(v)


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "Bearer"
    expires_in: int


class RefreshIn(BaseModel):
    refresh_token: str
