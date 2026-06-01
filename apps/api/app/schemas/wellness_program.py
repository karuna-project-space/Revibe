from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


# ---- Items -------------------------------------------------------------


class WellnessProgramItemIn(BaseModel):
    service_id: UUID
    quantity: Annotated[int, Field(ge=1, le=100)] = 1


class WellnessProgramItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    service_id: UUID
    quantity: int
    position: int
    # Enriched when listed via the program endpoint.
    service_name: str | None = None


class WellnessProgramItemsReplaceIn(BaseModel):
    items: list[WellnessProgramItemIn]


# ---- Offerings (merchant CRUD + public) --------------------------------


class WellnessProgramIn(BaseModel):
    name: Annotated[str, Field(min_length=2, max_length=160)]
    description: Annotated[str | None, Field(max_length=4000)] = None
    price_amount_cents: Annotated[int, Field(ge=1)]
    price_currency: Annotated[str, Field(min_length=3, max_length=3)] = "USD"
    validity_days: Annotated[int, Field(ge=1, le=3650)] = 60
    is_active: bool = True


class WellnessProgramUpdateIn(BaseModel):
    name: Annotated[str | None, Field(min_length=2, max_length=160)] = None
    description: Annotated[str | None, Field(max_length=4000)] = None
    price_amount_cents: Annotated[int | None, Field(ge=1)] = None
    price_currency: Annotated[str | None, Field(min_length=3, max_length=3)] = None
    validity_days: Annotated[int | None, Field(ge=1, le=3650)] = None
    is_active: bool | None = None


class WellnessProgramOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    name: str
    description: str | None
    price_amount_cents: int
    price_currency: str
    validity_days: int
    is_active: bool
    items: list[WellnessProgramItemOut] = []


# ---- Customer-purchased programs ---------------------------------------


class CustomerWellnessProgramCreditOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    service_id: UUID
    total: int
    remaining: int
    service_name: str | None = None


class CustomerWellnessProgramOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    program_id: UUID
    purchased_at: datetime
    expires_at: datetime
    status: str
    program_name: str | None = None
    vendor_name: str | None = None
    credits: list[CustomerWellnessProgramCreditOut] = []
