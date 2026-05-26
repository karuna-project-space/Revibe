from datetime import UTC, datetime, timedelta

from fastapi import APIRouter
from sqlalchemy import func, select

from app.api.deps import CurrentAdmin, DbSession
from app.db.models.booking import Booking
from app.db.models.cancellation_fee import CancellationFee
from app.db.models.vendor import Vendor
from app.schemas.admin_stats import (
    AdminOverview,
    PendingFeeSummary,
    VendorRatingSummary,
)

router = APIRouter()


@router.get("/stats/overview", response_model=AdminOverview)
async def admin_overview(admin: CurrentAdmin, db: DbSession) -> AdminOverview:
    now = datetime.now(UTC)
    thirty_days_ago = now - timedelta(days=30)

    # --- Vendor counts ---
    vendors_total = (
        await db.execute(
            select(func.count(Vendor.id)).where(Vendor.deleted_at.is_(None))
        )
    ).scalar_one()
    vendors_approved = (
        await db.execute(
            select(func.count(Vendor.id)).where(
                Vendor.deleted_at.is_(None), Vendor.status == "approved"
            )
        )
    ).scalar_one()
    vendors_pending = (
        await db.execute(
            select(func.count(Vendor.id)).where(
                Vendor.deleted_at.is_(None), Vendor.status == "pending_review"
            )
        )
    ).scalar_one()

    # --- Bookings, lifetime ---
    bookings_total = (
        await db.execute(
            select(func.count(Booking.id)).where(Booking.deleted_at.is_(None))
        )
    ).scalar_one()
    bookings_cancelled = (
        await db.execute(
            select(func.count(Booking.id)).where(
                Booking.deleted_at.is_(None), Booking.status == "cancelled"
            )
        )
    ).scalar_one()
    cancelled_by_customer = (
        await db.execute(
            select(func.count(Booking.id)).where(
                Booking.deleted_at.is_(None),
                Booking.status == "cancelled",
                Booking.cancelled_by == "customer",
            )
        )
    ).scalar_one()
    cancelled_by_vendor = (
        await db.execute(
            select(func.count(Booking.id)).where(
                Booking.deleted_at.is_(None),
                Booking.status == "cancelled",
                Booking.cancelled_by == "vendor",
            )
        )
    ).scalar_one()
    lifetime_rate = (
        (bookings_cancelled / bookings_total) if bookings_total else 0.0
    )

    # --- Bookings, last 30 days ---
    bookings_30 = (
        await db.execute(
            select(func.count(Booking.id)).where(
                Booking.deleted_at.is_(None),
                Booking.created_at >= thirty_days_ago,
            )
        )
    ).scalar_one()
    cancelled_30 = (
        await db.execute(
            select(func.count(Booking.id)).where(
                Booking.deleted_at.is_(None),
                Booking.created_at >= thirty_days_ago,
                Booking.status == "cancelled",
            )
        )
    ).scalar_one()
    rate_30 = (cancelled_30 / bookings_30) if bookings_30 else 0.0

    # --- Platform rating (sum-weighted avg across approved vendors) ---
    rating_row = (
        await db.execute(
            select(
                func.sum(Vendor.rating_avg * Vendor.rating_count),
                func.sum(Vendor.rating_count),
            ).where(
                Vendor.deleted_at.is_(None),
                Vendor.status == "approved",
                Vendor.rating_count > 0,
            )
        )
    ).one()
    weighted_sum, total_count = rating_row
    platform_rating = (
        (float(weighted_sum) / float(total_count)) if total_count else None
    )

    # --- Pending cancellation fees ---
    pending_rows = list(
        await db.execute(
            select(
                CancellationFee.currency,
                func.sum(CancellationFee.amount_cents),
                func.count(CancellationFee.id),
            )
            .where(
                CancellationFee.status == "pending",
                CancellationFee.deleted_at.is_(None),
            )
            .group_by(CancellationFee.currency)
        )
    )
    pending_count = sum(row[2] for row in pending_rows)
    pending_total: dict[str, int] = {
        row[0]: int(row[1] or 0) for row in pending_rows
    }

    # --- Rankings ---
    top_rated: list[VendorRatingSummary] = []
    top_rated_vendors = list(
        await db.scalars(
            select(Vendor)
            .where(
                Vendor.deleted_at.is_(None),
                Vendor.status == "approved",
                Vendor.rating_count > 0,
            )
            .order_by(Vendor.rating_avg.desc().nullslast())
            .limit(5)
        )
    )
    for v in top_rated_vendors:
        top_rated.append(await _rating_summary(db, v))

    # Worst cancellation rate among vendors with at least 3 bookings
    worst_cancellation: list[VendorRatingSummary] = []
    candidates = list(
        await db.scalars(
            select(Vendor).where(
                Vendor.deleted_at.is_(None), Vendor.status == "approved"
            )
        )
    )
    scored = []
    for v in candidates:
        total, cancelled = await _booking_counts(db, v.id)
        if total >= 3:
            scored.append((v, total, cancelled, cancelled / total))
    scored.sort(key=lambda x: x[3], reverse=True)
    for v, total, cancelled, rate in scored[:5]:
        if rate <= 0:
            break
        worst_cancellation.append(
            VendorRatingSummary(
                vendor_id=v.id,
                name=v.name,
                category=v.category,
                rating_avg=float(v.rating_avg) if v.rating_avg is not None else None,
                rating_count=v.rating_count or 0,
                cancellation_rate=round(rate, 4),
                total_bookings=total,
            )
        )

    return AdminOverview(
        vendors_total=vendors_total,
        vendors_approved=vendors_approved,
        vendors_pending_review=vendors_pending,
        bookings_total=bookings_total,
        bookings_cancelled=bookings_cancelled,
        bookings_cancellation_rate=round(lifetime_rate, 4),
        cancelled_by_customer=cancelled_by_customer,
        cancelled_by_vendor=cancelled_by_vendor,
        bookings_last_30d=bookings_30,
        cancelled_last_30d=cancelled_30,
        cancellation_rate_last_30d=round(rate_30, 4),
        platform_rating_avg=(
            round(platform_rating, 2) if platform_rating is not None else None
        ),
        platform_rating_count=int(total_count or 0),
        pending_fees=PendingFeeSummary(
            count=pending_count, total_cents_by_currency=pending_total
        ),
        top_rated=top_rated,
        worst_cancellation=worst_cancellation,
    )


async def _booking_counts(db, vendor_id) -> tuple[int, int]:
    total = (
        await db.execute(
            select(func.count(Booking.id)).where(
                Booking.vendor_id == vendor_id, Booking.deleted_at.is_(None)
            )
        )
    ).scalar_one()
    cancelled = (
        await db.execute(
            select(func.count(Booking.id)).where(
                Booking.vendor_id == vendor_id,
                Booking.deleted_at.is_(None),
                Booking.status == "cancelled",
            )
        )
    ).scalar_one()
    return total, cancelled


async def _rating_summary(db, v: Vendor) -> VendorRatingSummary:
    total, cancelled = await _booking_counts(db, v.id)
    rate = (cancelled / total) if total else 0.0
    return VendorRatingSummary(
        vendor_id=v.id,
        name=v.name,
        category=v.category,
        rating_avg=float(v.rating_avg) if v.rating_avg is not None else None,
        rating_count=v.rating_count or 0,
        cancellation_rate=round(rate, 4),
        total_bookings=total,
    )
