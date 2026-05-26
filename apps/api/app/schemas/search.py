from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.vendor import VendorCategory

SortBy = Literal["relevance", "distance", "rating", "price_asc", "price_desc"]


class SearchLocation(BaseModel):
    address_line1: str | None
    city: str | None
    country: str | None
    lat: float | None
    lng: float | None


class SearchHitOut(BaseModel):
    vendor_id: UUID
    name: str
    slug: str
    category: VendorCategory
    description: str | None
    primary_location: SearchLocation
    distance_km: float | None
    rating_avg: float | None
    rating_count: int
    min_price_cents: int | None
    max_price_cents: int | None
    cover_image_url: str | None


class SearchResultOut(BaseModel):
    items: list[SearchHitOut]
    total: int
    limit: int
    offset: int


class PublicVendorLocation(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    label: str | None
    address_line1: str
    address_line2: str | None
    city: str
    state: str | None
    country: str
    postal_code: str | None
    lat: float
    lng: float
    is_primary: bool


class PublicVendor(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    slug: str
    category: VendorCategory
    description: str | None
    primary_location: PublicVendorLocation | None
    locations: list[PublicVendorLocation]
    rating_avg: float | None
    rating_count: int
    min_service_price_cents: int | None
    max_service_price_cents: int | None
    cover_image_url: str | None
    created_at: datetime


SearchQuery = Annotated[str, Field(min_length=1, max_length=200)]
