from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

CancelledBy = Literal["customer", "vendor", "admin"]
FeeStatus = Literal["pending", "applied", "waived"]


class CancelBookingIn(BaseModel):
    reason: Annotated[str | None, Field(max_length=1000)] = None


class CancellationFeeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    source_booking_id: UUID | None
    amount_cents: int
    currency: str
    status: FeeStatus
    applied_to_booking_id: UUID | None
    applied_at: datetime | None
    waived_by: UUID | None
    waived_at: datetime | None
    waived_reason: str | None
    created_at: datetime


class WaiveFeeIn(BaseModel):
    reason: Annotated[str, Field(min_length=2, max_length=1000)]


class CancellationQuote(BaseModel):
    """Preview the cost of cancelling. Drives the warning shown to customers."""

    will_charge_fee: bool
    free_cancellation_hours: int
    fee_amount_cents: int
    fee_currency: str
