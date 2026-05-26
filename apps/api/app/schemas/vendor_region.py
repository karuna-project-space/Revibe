from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class VendorRegionIn(BaseModel):
    country: Annotated[str, Field(min_length=2, max_length=2)]
    currency: Annotated[str | None, Field(min_length=3, max_length=3)] = None
    is_primary: bool = False


class VendorRegionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    country: str
    currency: str
    is_primary: bool
