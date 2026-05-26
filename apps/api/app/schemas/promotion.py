from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

DiscountType = Literal["percent", "fixed"]
PromotionStatus = Literal["active", "paused"]


class PromotionCreateIn(BaseModel):
    code: Annotated[str | None, Field(min_length=2, max_length=64, pattern=r"^[A-Z0-9_-]+$")] = None
    title: Annotated[str, Field(min_length=2, max_length=255)]
    description: Annotated[str | None, Field(max_length=2000)] = None
    discount_type: DiscountType
    discount_value: Annotated[float, Field(gt=0)]
    # ISO-4217. For fixed-amount promos this is the currency of
    # discount_value. For percent promos it scopes the promotion to bookings
    # in the matching currency, so a vendor with shops in multiple regions
    # can run region-specific offers.
    currency: Annotated[str, Field(min_length=3, max_length=3)] = "USD"
    service_id: UUID | None = None
    starts_at: datetime
    ends_at: datetime
    max_redemptions: Annotated[int | None, Field(ge=1)] = None
    max_per_user: Annotated[int, Field(ge=1, le=100)] = 1

    @field_validator("code", mode="before")
    @classmethod
    def _uppercase_code(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return v.strip().upper() or None

    @model_validator(mode="after")
    def _checks(self) -> "PromotionCreateIn":
        if self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be after starts_at")
        if self.discount_type == "percent" and self.discount_value > 100:
            raise ValueError("percent discount must be ≤ 100")
        return self


class PromotionUpdateIn(BaseModel):
    title: Annotated[str | None, Field(min_length=2, max_length=255)] = None
    description: Annotated[str | None, Field(max_length=2000)] = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    max_redemptions: Annotated[int | None, Field(ge=1)] = None
    max_per_user: Annotated[int | None, Field(ge=1, le=100)] = None
    status: PromotionStatus | None = None


class PromotionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    code: str | None
    title: str
    description: str | None
    discount_type: DiscountType
    discount_value: float
    currency: str
    service_id: UUID | None
    starts_at: datetime
    ends_at: datetime
    max_redemptions: int | None
    max_per_user: int
    status: PromotionStatus
    created_at: datetime


class PromotionStats(BaseModel):
    promotion_id: UUID
    redemptions: int
    discount_amount_cents: int


class PromotionPreview(BaseModel):
    """A read-only customer-facing view (no code echoed if private)."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    description: str | None
    discount_type: DiscountType
    discount_value: float
    currency: str
    service_id: UUID | None
    starts_at: datetime
    ends_at: datetime
    requires_code: bool


def to_preview(p) -> PromotionPreview:
    return PromotionPreview(
        id=p.id,
        title=p.title,
        description=p.description,
        discount_type=p.discount_type,
        discount_value=float(p.discount_value),
        currency=p.currency,
        service_id=p.service_id,
        starts_at=p.starts_at,
        ends_at=p.ends_at,
        requires_code=p.code is not None,
    )
