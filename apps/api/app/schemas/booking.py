from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

BookingStatus = Literal["pending", "confirmed", "in_progress", "completed", "cancelled", "no_show"]


class ServiceCreateIn(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=255)]
    description: Annotated[str | None, Field(max_length=2000)] = None
    duration_minutes: Annotated[int, Field(ge=5, le=480)]
    price_amount_cents: Annotated[int, Field(ge=0)]
    price_currency: Annotated[str, Field(min_length=3, max_length=3)] = "USD"
    requires_consultation: bool = False


class ServiceUpdateIn(BaseModel):
    name: Annotated[str | None, Field(min_length=1, max_length=255)] = None
    description: Annotated[str | None, Field(max_length=2000)] = None
    duration_minutes: Annotated[int | None, Field(ge=5, le=480)] = None
    price_amount_cents: Annotated[int | None, Field(ge=0)] = None
    price_currency: Annotated[str | None, Field(min_length=3, max_length=3)] = None
    is_active: bool | None = None
    requires_consultation: bool | None = None


class ServiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    name: str
    description: str | None
    duration_minutes: int
    price_amount_cents: int
    price_currency: str
    is_active: bool
    requires_consultation: bool


class SlotOut(BaseModel):
    starts_at: datetime
    ends_at: datetime


class SlotsOut(BaseModel):
    service_id: UUID
    date: date
    slots: list[SlotOut]


class BookingCreateIn(BaseModel):
    vendor_id: UUID
    service_id: UUID
    starts_at: datetime
    notes: Annotated[str | None, Field(max_length=2000)] = None
    promo_code: Annotated[str | None, Field(min_length=2, max_length=64)] = None
    gift_card_code: Annotated[str | None, Field(min_length=8, max_length=32)] = None
    # Redeem a prepaid treatment course instead of paying. When true the
    # soonest-expiring usable course for this service is spent (total 0).
    use_treatment_package: bool = False
    treatment_package_id: UUID | None = None
    # Redeem a wellness-program credit pool that covers this service.
    use_wellness_program: bool = False
    # Link this booking as a follow-up to a prior visit.
    parent_booking_id: UUID | None = None


class BookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    customer_id: UUID
    vendor_id: UUID
    service_id: UUID
    location_id: UUID | None
    starts_at: datetime
    ends_at: datetime
    status: BookingStatus
    subtotal_amount_cents: int | None
    discount_amount_cents: int
    total_amount_cents: int
    gift_card_redeemed_cents: int
    late_fee_amount_cents: int = 0
    currency: str
    notes: str | None
    promotion_id: UUID | None
    gift_card_id: UUID | None
    cancelled_at: datetime | None = None
    cancelled_by: str | None = None
    cancellation_reason: str | None = None
    rescheduled_at: datetime | None = None
    rescheduled_count: int = 0
    treatment_package_id: UUID | None = None
    wellness_program_credit_id: UUID | None = None
    parent_booking_id: UUID | None = None
    followup_recommended_at: datetime | None = None
    created_at: datetime


class BookingRescheduleIn(BaseModel):
    starts_at: datetime


class RescheduleQuote(BaseModel):
    """Whether the customer can still reschedule this booking without canceling."""

    can_reschedule: bool
    cutoff_hours: int
    hours_until_start: float


class VendorBookingStats(BaseModel):
    """Aggregate stats for the vendor's own dashboard."""

    total_bookings: int
    upcoming_count: int
    completed_count: int
    cancelled_count: int
    cancelled_by_customer: int
    cancelled_by_vendor: int
    no_show_count: int
    cancellation_rate: float  # 0.0–1.0 — total cancellations / total bookings
    rating_avg: float | None
    rating_count: int


class VendorReviewOut(BaseModel):
    """Merchant-facing review row with the service name + customer first name."""

    id: UUID
    rating: int
    body: str | None
    created_at: datetime
    customer_name: str | None
    service_name: str | None
    booking_id: UUID


class VendorBookingOut(BaseModel):
    """Vendor-facing booking row with denormalized service + customer info."""

    id: UUID
    starts_at: datetime
    ends_at: datetime
    status: BookingStatus
    service_id: UUID
    service_name: str
    customer_id: UUID
    customer_name: str | None
    customer_phone: str | None
    total_amount_cents: int
    currency: str
    notes: str | None
    cancelled_at: datetime | None = None
    cancelled_by: str | None = None
    cancellation_reason: str | None = None
    rescheduled_at: datetime | None = None
    rescheduled_count: int = 0
    treatment_package_id: UUID | None = None
    parent_booking_id: UUID | None = None
    followup_recommended_at: datetime | None = None
    created_at: datetime
