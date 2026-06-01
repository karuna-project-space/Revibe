from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class TreatmentPackageIn(BaseModel):
    service_id: UUID
    name: Annotated[str, Field(min_length=2, max_length=160)]
    description: Annotated[str | None, Field(max_length=2000)] = None
    session_count: Annotated[int, Field(ge=1, le=100)]
    price_amount_cents: Annotated[int, Field(ge=1)]
    price_currency: Annotated[str, Field(min_length=3, max_length=3)] = "USD"
    validity_days: Annotated[int, Field(ge=1, le=3650)] = 180
    is_active: bool = True


class TreatmentPackageUpdateIn(BaseModel):
    name: Annotated[str | None, Field(min_length=2, max_length=160)] = None
    description: Annotated[str | None, Field(max_length=2000)] = None
    session_count: Annotated[int | None, Field(ge=1, le=100)] = None
    price_amount_cents: Annotated[int | None, Field(ge=1)] = None
    price_currency: Annotated[str | None, Field(min_length=3, max_length=3)] = None
    validity_days: Annotated[int | None, Field(ge=1, le=3650)] = None
    is_active: bool | None = None


class TreatmentPackageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    service_id: UUID
    name: str
    description: str | None
    session_count: int
    price_amount_cents: int
    price_currency: str
    validity_days: int
    is_active: bool


class CustomerTreatmentPackageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    package_id: UUID
    service_id: UUID
    sessions_total: int
    sessions_remaining: int
    purchased_at: datetime
    expires_at: datetime
    status: str
    # Enriched on the customer "my courses" view.
    vendor_name: str | None = None
    service_name: str | None = None


class FollowUpRecommendIn(BaseModel):
    # null clears the recommendation.
    recommended_at: datetime | None = None


class FollowUpScheduleIn(BaseModel):
    starts_at: datetime
    notes: Annotated[str | None, Field(max_length=2000)] = None
