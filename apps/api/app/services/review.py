from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.booking import Booking
from app.db.models.review import Review
from app.db.models.vendor import Vendor


class ReviewError(Exception):
    """Domain error in the review flow."""


class BookingNotEligible(ReviewError):
    pass


class AlreadyReviewed(ReviewError):
    pass


async def upsert_review_for_booking(
    db: AsyncSession,
    *,
    booking_id: UUID,
    customer_id: UUID,
    rating: int,
    body: str | None,
) -> tuple[Review, Vendor]:
    booking = await db.scalar(
        select(Booking).where(
            Booking.id == booking_id,
            Booking.customer_id == customer_id,
            Booking.deleted_at.is_(None),
        )
    )
    if booking is None:
        raise BookingNotEligible("Booking not found")
    if booking.status == "cancelled":
        raise BookingNotEligible("Cancelled bookings cannot be reviewed")
    if booking.ends_at > datetime.now(UTC):
        raise BookingNotEligible("Booking is in the future")

    existing = await db.scalar(
        select(Review).where(
            Review.booking_id == booking_id, Review.deleted_at.is_(None)
        )
    )
    if existing is not None:
        raise AlreadyReviewed("You've already reviewed this booking")

    review = Review(
        booking_id=booking_id,
        customer_id=customer_id,
        vendor_id=booking.vendor_id,
        rating=rating,
        body=body,
    )
    db.add(review)
    await db.flush()

    vendor = await _recompute_vendor_aggregate(db, booking.vendor_id)
    if vendor is not None and vendor.status == "approved":
        # local import to avoid cycle (vendor_svc → search_svc → ...)
        from app.services import vendor as vendor_svc

        await vendor_svc._index(db, vendor)
    return review, vendor


async def _recompute_vendor_aggregate(db: AsyncSession, vendor_id: UUID) -> Vendor:
    stats = (
        await db.execute(
            select(func.avg(Review.rating), func.count(Review.id)).where(
                Review.vendor_id == vendor_id, Review.deleted_at.is_(None)
            )
        )
    ).one()
    avg, count = stats
    vendor = await db.scalar(select(Vendor).where(Vendor.id == vendor_id))
    if vendor is None:  # vendor deleted between review creation and now (rare)
        return None  # type: ignore[return-value]
    vendor.rating_avg = float(avg) if avg is not None else None
    vendor.rating_count = int(count or 0)
    await db.flush()
    return vendor


async def list_reviews_for_vendor(
    db: AsyncSession, *, vendor_id: UUID, limit: int = 20, offset: int = 0
) -> list[Review]:
    rows = await db.scalars(
        select(Review)
        .where(Review.vendor_id == vendor_id, Review.deleted_at.is_(None))
        .order_by(Review.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    return list(rows)


async def list_reviews_by_customer(
    db: AsyncSession, *, customer_id: UUID
) -> list[Review]:
    rows = await db.scalars(
        select(Review)
        .where(Review.customer_id == customer_id, Review.deleted_at.is_(None))
        .order_by(Review.created_at.desc())
    )
    return list(rows)
