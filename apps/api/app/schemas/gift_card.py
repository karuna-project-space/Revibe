from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class OfferingUpsertIn(BaseModel):
    is_active: bool = True
    denominations_cents: Annotated[
        list[Annotated[int, Field(ge=100)]], Field(min_length=0, max_length=12)
    ] = []
    allow_custom_amount: bool = False
    min_amount_cents: Annotated[int | None, Field(ge=100)] = None
    max_amount_cents: Annotated[int | None, Field(ge=100)] = None
    validity_days: Annotated[int, Field(ge=1, le=1825)] = 365
    currency: Annotated[str, Field(min_length=3, max_length=3)] = "USD"

    @field_validator("denominations_cents")
    @classmethod
    def _sorted_unique(cls, v: list[int]) -> list[int]:
        return sorted(set(v))

    @model_validator(mode="after")
    def _checks(self) -> "OfferingUpsertIn":
        if (
            self.min_amount_cents is not None
            and self.max_amount_cents is not None
            and self.min_amount_cents > self.max_amount_cents
        ):
            raise ValueError("min_amount_cents must be ≤ max_amount_cents")
        if self.allow_custom_amount and self.min_amount_cents is None:
            raise ValueError(
                "min_amount_cents is required when allow_custom_amount is true"
            )
        if not self.allow_custom_amount and not self.denominations_cents:
            raise ValueError(
                "Either set at least one denomination or allow custom amounts"
            )
        return self


class OfferingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    is_active: bool
    denominations_cents: list[int]
    allow_custom_amount: bool
    min_amount_cents: int | None
    max_amount_cents: int | None
    validity_days: int
    currency: str


class GiftCardPurchaseIn(BaseModel):
    vendor_id: UUID
    amount_cents: Annotated[int, Field(ge=100)]
    recipient_name: Annotated[str | None, Field(max_length=255)] = None
    recipient_email: EmailStr | None = None
    message: Annotated[str | None, Field(max_length=2000)] = None


GiftCardStatus = Literal["active", "redeemed", "expired"]


class GiftCardOut(BaseModel):
    """Returned to the purchaser (includes the secret ``code``)."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    code: str
    purchaser_user_id: UUID
    recipient_name: str | None
    recipient_email: EmailStr | None
    message: str | None
    initial_amount_cents: int
    current_balance_cents: int
    currency: str
    expires_at: datetime
    purchased_at: datetime
    status: GiftCardStatus


class GiftCardBalance(BaseModel):
    """Public balance lookup — does NOT echo the code or purchaser identity."""

    vendor_id: UUID
    current_balance_cents: int
    currency: str
    expires_at: datetime
    status: GiftCardStatus
