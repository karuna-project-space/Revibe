from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

VendorCategory = Literal[
    "salon",
    "spa",
    "gym",
    "fitness_studio",
    "yoga",
    "nail_bar",
    "beauty_clinic",
    "wellness_center",
    "dermatology",
    "cosmetology",
]

VendorStatus = Literal["draft", "pending_review", "approved", "rejected", "suspended"]

CommerceFlow = Literal["booking", "subscription"]

# Drives whether the merchant onboarding gate requires services-with-prices or
# at least one subscription plan, and which CTA the customer surface leads
# with. Vendors can still carry the *other* flow's data (a gym can have
# bookings for PT sessions; a salon can publish a single-perk membership);
# this map controls primacy, not exclusivity.
CATEGORY_FLOW: dict[str, CommerceFlow] = {
    "salon": "booking",
    "spa": "booking",
    "nail_bar": "booking",
    "beauty_clinic": "booking",
    "dermatology": "booking",
    "cosmetology": "booking",
    "wellness_center": "booking",
    "gym": "subscription",
    "fitness_studio": "subscription",
    "yoga": "subscription",
}


def flow_for_category(category: str) -> CommerceFlow:
    return CATEGORY_FLOW.get(category, "booking")

DocType = Literal[
    # Mandatory KYC for merchant approval
    "company_registration",
    "gst_certificate",
    "pan",
    "tax_certificate",
    # Legacy / optional supporting docs (still accepted by upload)
    "business_license",
    "id_proof",
    "address_proof",
]


class VendorCreateIn(BaseModel):
    name: Annotated[str, Field(min_length=2, max_length=255)]
    category: VendorCategory
    description: Annotated[str | None, Field(max_length=2000)] = None
    contact_email: EmailStr | None = None
    contact_phone: Annotated[str | None, Field(max_length=32)] = None


class VendorUpdateIn(BaseModel):
    name: Annotated[str | None, Field(min_length=2, max_length=255)] = None
    category: VendorCategory | None = None
    description: Annotated[str | None, Field(max_length=2000)] = None
    contact_email: EmailStr | None = None
    contact_phone: Annotated[str | None, Field(max_length=32)] = None


class VendorLocationIn(BaseModel):
    # `region_id` ties this shop to one of the vendor's declared operating
    # regions. New shops must reference an existing region; the country on
    # the location must match the region's country.
    region_id: UUID
    label: Annotated[str | None, Field(max_length=120)] = None
    address_line1: Annotated[str, Field(min_length=3, max_length=255)]
    address_line2: Annotated[str | None, Field(max_length=255)] = None
    city: Annotated[str, Field(min_length=1, max_length=120)]
    state: Annotated[str | None, Field(max_length=120)] = None
    country: Annotated[str, Field(min_length=2, max_length=2)]
    postal_code: Annotated[str | None, Field(max_length=20)] = None
    lat: Annotated[float, Field(ge=-90, le=90)]
    lng: Annotated[float, Field(ge=-180, le=180)]
    is_primary: bool = False


class VendorLocationImageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    location_id: UUID
    url: str
    sort_order: int


class VendorLocationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    region_id: UUID | None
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
    cover_image_url: str | None = None
    gallery: list[VendorLocationImageOut] = []


class VendorDocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    doc_type: DocType
    file_name: str
    mime_type: str
    size_bytes: int
    status: str
    created_at: datetime


class VendorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    owner_user_id: UUID
    name: str
    slug: str
    category: VendorCategory
    description: str | None
    contact_email: str | None
    contact_phone: str | None
    status: VendorStatus
    submitted_at: datetime | None
    reviewed_at: datetime | None
    rejection_reason: str | None
    created_at: datetime


class VendorDetailOut(VendorOut):
    locations: list[VendorLocationOut] = []
    documents: list[VendorDocumentOut] = []


class VendorRejectIn(BaseModel):
    reason: Annotated[str, Field(min_length=3, max_length=1000)]
