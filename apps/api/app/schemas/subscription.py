from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

BillingPeriod = Literal["monthly", "quarterly", "yearly"]
SubscriptionStatus = Literal[
    "trialing", "active", "past_due", "cancelled", "expired"
]


class SubscriptionPlanIn(BaseModel):
    name: Annotated[str, Field(min_length=2, max_length=120)]
    description: Annotated[str | None, Field(max_length=2000)] = None
    perks: Annotated[str | None, Field(max_length=2000)] = None
    billing_period: BillingPeriod
    price_amount_cents: Annotated[int, Field(gt=0)]
    price_currency: Annotated[str, Field(min_length=3, max_length=3)] = "USD"
    max_concurrent_visits: Annotated[int | None, Field(ge=1)] = None
    is_active: bool = True


class SubscriptionPlanUpdateIn(BaseModel):
    name: Annotated[str | None, Field(min_length=2, max_length=120)] = None
    description: Annotated[str | None, Field(max_length=2000)] = None
    perks: Annotated[str | None, Field(max_length=2000)] = None
    billing_period: BillingPeriod | None = None
    price_amount_cents: Annotated[int | None, Field(gt=0)] = None
    price_currency: Annotated[str | None, Field(min_length=3, max_length=3)] = None
    max_concurrent_visits: Annotated[int | None, Field(ge=1)] = None
    is_active: bool | None = None


class SubscriptionPlanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    name: str
    description: str | None
    perks: str | None
    billing_period: BillingPeriod
    price_amount_cents: int
    price_currency: str
    max_concurrent_visits: int | None
    is_active: bool


class SubscribeIn(BaseModel):
    plan_id: UUID


class SubscriptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    customer_id: UUID
    vendor_id: UUID
    plan_id: UUID
    started_at: datetime
    current_period_start: datetime
    current_period_end: datetime
    status: SubscriptionStatus
    auto_renew: bool
    cancel_at_period_end: bool
    cancelled_at: datetime | None


class SubscriptionDetailOut(SubscriptionOut):
    """Customer-facing detail with the plan + vendor name denormalized."""

    plan: SubscriptionPlanOut
    vendor_name: str
    vendor_slug: str


class SubscriptionTransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    subscription_id: UUID
    amount_cents: int
    currency: str
    status: Literal["succeeded", "failed"]
    period_start: datetime
    period_end: datetime
    created_at: datetime
