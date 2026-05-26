from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ReviewCreateIn(BaseModel):
    rating: Annotated[int, Field(ge=1, le=5)]
    body: Annotated[str | None, Field(max_length=2000)] = None


class ReviewOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    booking_id: UUID
    customer_id: UUID
    vendor_id: UUID
    rating: int
    body: str | None
    created_at: datetime


class VendorRating(BaseModel):
    rating_avg: float | None
    rating_count: int
