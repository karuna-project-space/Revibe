from datetime import date
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class StaffCredentialIn(BaseModel):
    name: Annotated[str, Field(min_length=2, max_length=255)]
    issuer: Annotated[str | None, Field(max_length=255)] = None
    issued_at: date | None = None
    expires_at: date | None = None
    proof_url: Annotated[str | None, Field(max_length=1024)] = None


class StaffCredentialOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    staff_id: UUID
    name: str
    issuer: str | None
    issued_at: date | None
    expires_at: date | None
    proof_url: str | None


class StaffMemberIn(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=120)]
    title: Annotated[str | None, Field(max_length=120)] = None
    bio: Annotated[str | None, Field(max_length=2000)] = None
    photo_url: Annotated[str | None, Field(max_length=1024)] = None
    years_experience: Annotated[int | None, Field(ge=0, le=80)] = None
    languages: Annotated[str | None, Field(max_length=255)] = None
    display_order: Annotated[int, Field(ge=0)] = 0
    is_active: bool = True


class StaffMemberUpdateIn(BaseModel):
    name: Annotated[str | None, Field(min_length=1, max_length=120)] = None
    title: Annotated[str | None, Field(max_length=120)] = None
    bio: Annotated[str | None, Field(max_length=2000)] = None
    photo_url: Annotated[str | None, Field(max_length=1024)] = None
    years_experience: Annotated[int | None, Field(ge=0, le=80)] = None
    languages: Annotated[str | None, Field(max_length=255)] = None
    display_order: Annotated[int | None, Field(ge=0)] = None
    is_active: bool | None = None


class StaffMemberOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    name: str
    title: str | None
    bio: str | None
    photo_url: str | None
    years_experience: int | None
    languages: str | None
    display_order: int
    is_active: bool
    credentials: list[StaffCredentialOut] = []


class AmenityDef(BaseModel):
    key: str
    label: str
    group: str


class VendorAmenityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vendor_id: UUID
    amenity_key: str
    custom_label: str | None


class VendorAmenitiesUpdateIn(BaseModel):
    """Full replacement: every amenity the vendor wants published.

    Unknown keys are accepted only when paired with a `custom_label`.
    """

    amenities: list["VendorAmenityIn"]


class VendorAmenityIn(BaseModel):
    amenity_key: Annotated[str, Field(min_length=2, max_length=64)]
    custom_label: Annotated[str | None, Field(max_length=120)] = None


VendorAmenitiesUpdateIn.model_rebuild()
