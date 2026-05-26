from uuid import UUID

from pydantic import BaseModel


class VendorRatingSummary(BaseModel):
    vendor_id: UUID
    name: str
    category: str
    rating_avg: float | None
    rating_count: int
    cancellation_rate: float
    total_bookings: int


class PendingFeeSummary(BaseModel):
    count: int
    total_cents_by_currency: dict[str, int]


class AdminOverview(BaseModel):
    # Marketplace
    vendors_total: int
    vendors_approved: int
    vendors_pending_review: int

    # Bookings — lifetime
    bookings_total: int
    bookings_cancelled: int
    bookings_cancellation_rate: float
    cancelled_by_customer: int
    cancelled_by_vendor: int

    # Bookings — last 30 days
    bookings_last_30d: int
    cancelled_last_30d: int
    cancellation_rate_last_30d: float

    # Quality
    platform_rating_avg: float | None
    platform_rating_count: int

    # Pending cancellation fees
    pending_fees: PendingFeeSummary

    # Rankings
    top_rated: list[VendorRatingSummary]
    worst_cancellation: list[VendorRatingSummary]
