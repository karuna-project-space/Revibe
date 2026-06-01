from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class CheckInOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    customer_id: UUID
    vendor_id: UUID
    location_id: UUID | None
    subscription_id: UUID | None
    checked_in_at: datetime
    checked_out_at: datetime | None
    source: str
    # Optional joined info populated by the endpoints.
    # `customer_name`/`phone` are filled on merchant-side views; `vendor_name`
    # is filled on the customer's "my check-ins" view so they can tell which
    # gym they walked into.
    customer_name: str | None = None
    customer_phone: str | None = None
    vendor_name: str | None = None


class MerchantLogCheckInIn(BaseModel):
    customer_id: UUID
    location_id: UUID | None = None


class MemberOut(BaseModel):
    """One row of the merchant Members tab."""

    subscription_id: UUID
    customer_id: UUID
    customer_name: str | None
    customer_phone: str | None
    plan_id: UUID
    plan_name: str
    plan_price_cents: int
    plan_currency: str
    status: str
    started_at: datetime
    current_period_end: datetime
    cancel_at_period_end: bool
    last_check_in_at: datetime | None
    visit_count: int


class CheckInStatsOut(BaseModel):
    today_count: int
    window_days: int
    window_count: int
    distinct_members: int


class CheckOutIn(BaseModel):
    check_in_id: Annotated[UUID, Field()]
