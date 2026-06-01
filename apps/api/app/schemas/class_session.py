from datetime import datetime, time
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, computed_field

ClassType = Literal["yoga_class", "meditation", "retreat", "corporate"]
PaymentMethod = Literal["package", "membership"]


# ---- Schedule rules -----------------------------------------------------


class ScheduleRuleIn(BaseModel):
    day_of_week: Annotated[int, Field(ge=0, le=6)]  # Monday=0 … Sunday=6
    start_time: time


class ScheduleRuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    day_of_week: int
    start_time: time


class ScheduleReplaceIn(BaseModel):
    rules: list[ScheduleRuleIn]


# ---- Templates ----------------------------------------------------------


class ClassTemplateIn(BaseModel):
    title: Annotated[str, Field(min_length=2, max_length=160)]
    description: Annotated[str | None, Field(max_length=4000)] = None
    class_type: ClassType = "yoga_class"
    location_id: UUID | None = None
    instructor_staff_id: UUID | None = None
    capacity: Annotated[int, Field(ge=1, le=1000)] = 20
    duration_minutes: Annotated[int, Field(ge=5, le=1440)] = 60
    credit_cost: Annotated[int, Field(ge=0, le=50)] = 1
    membership_eligible: bool = True
    is_active: bool = True


class ClassTemplateUpdateIn(BaseModel):
    title: Annotated[str | None, Field(min_length=2, max_length=160)] = None
    description: Annotated[str | None, Field(max_length=4000)] = None
    class_type: ClassType | None = None
    location_id: UUID | None = None
    instructor_staff_id: UUID | None = None
    capacity: Annotated[int | None, Field(ge=1, le=1000)] = None
    duration_minutes: Annotated[int | None, Field(ge=5, le=1440)] = None
    credit_cost: Annotated[int | None, Field(ge=0, le=50)] = None
    membership_eligible: bool | None = None
    is_active: bool | None = None


class ClassTemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    location_id: UUID | None
    instructor_staff_id: UUID | None
    title: str
    description: str | None
    class_type: str
    capacity: int
    duration_minutes: int
    credit_cost: int
    membership_eligible: bool
    is_active: bool
    schedule: list[ScheduleRuleOut] = []


# ---- Sessions -----------------------------------------------------------


class GenerateSessionsIn(BaseModel):
    weeks_ahead: Annotated[int, Field(ge=1, le=12)] = 4


class ClassSessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    template_id: UUID
    vendor_id: UUID
    location_id: UUID | None
    instructor_staff_id: UUID | None
    title: str
    class_type: str
    starts_at: datetime
    ends_at: datetime
    capacity: int
    booked_count: int
    status: str
    # Enriched from the parent template when surfaced to customers.
    credit_cost: int = 1
    membership_eligible: bool = True

    @computed_field
    @property
    def seats_left(self) -> int:
        return max(0, self.capacity - self.booked_count)


class RosterEntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    customer_id: UUID
    customer_name: str | None = None
    customer_phone: str | None = None
    payment_method: str
    status: str


# ---- Packages -----------------------------------------------------------


class ClassPackageIn(BaseModel):
    name: Annotated[str, Field(min_length=2, max_length=120)]
    description: Annotated[str | None, Field(max_length=2000)] = None
    credit_count: Annotated[int, Field(ge=1, le=1000)]
    price_amount_cents: Annotated[int, Field(ge=1)]
    price_currency: Annotated[str, Field(min_length=3, max_length=3)] = "USD"
    validity_days: Annotated[int, Field(ge=1, le=3650)] = 90
    is_active: bool = True


class ClassPackageUpdateIn(BaseModel):
    name: Annotated[str | None, Field(min_length=2, max_length=120)] = None
    description: Annotated[str | None, Field(max_length=2000)] = None
    credit_count: Annotated[int | None, Field(ge=1, le=1000)] = None
    price_amount_cents: Annotated[int | None, Field(ge=1)] = None
    price_currency: Annotated[str | None, Field(min_length=3, max_length=3)] = None
    validity_days: Annotated[int | None, Field(ge=1, le=3650)] = None
    is_active: bool | None = None


class ClassPackageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    name: str
    description: str | None
    credit_count: int
    price_amount_cents: int
    price_currency: str
    validity_days: int
    is_active: bool


class CustomerPackageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    package_id: UUID
    credits_total: int
    credits_remaining: int
    purchased_at: datetime
    expires_at: datetime
    status: str


# ---- Bookings -----------------------------------------------------------


class ClassBookIn(BaseModel):
    payment_method: PaymentMethod
    customer_package_id: UUID | None = None


class ClassBookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    session_id: UUID
    vendor_id: UUID
    payment_method: str
    customer_package_id: UUID | None
    subscription_id: UUID | None
    credits_spent: int
    status: str


class MyClassBookingOut(BaseModel):
    """A booking joined with its session for the customer's "my classes" view."""

    booking: ClassBookingOut
    session: ClassSessionOut
