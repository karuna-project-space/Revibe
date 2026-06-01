from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Body, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import aliased

from app.api.deps import CurrentUser, DbSession
from app.db.models.booking import Booking
from app.db.models.review import Review
from app.db.models.service import Service
from app.db.models.user import User
from app.db.models.vendor import Vendor
from app.schemas.booking import VendorBookingOut, VendorBookingStats, VendorReviewOut
from app.schemas.cancellation import CancelBookingIn
from app.schemas.treatment import FollowUpRecommendIn, FollowUpScheduleIn
from app.services import booking as booking_svc
from app.services import cancellation as cancel_svc
from app.services import vendor as vendor_svc

router = APIRouter()

BookingFilter = Literal["upcoming", "past", "all"]


async def _booking_out(db, booking_id: UUID) -> VendorBookingOut:
    """Re-fetch a booking with joined service + customer for the response."""
    customer = aliased(User)
    b, svc_name, cust_name, cust_phone, cust_id = (
        await db.execute(
            select(Booking, Service.name, customer.full_name, customer.phone, customer.id)
            .join(Service, Service.id == Booking.service_id)
            .join(customer, customer.id == Booking.customer_id)
            .where(Booking.id == booking_id)
        )
    ).one()
    return VendorBookingOut(
        id=b.id,
        starts_at=b.starts_at,
        ends_at=b.ends_at,
        status=b.status,
        service_id=b.service_id,
        service_name=svc_name,
        customer_id=cust_id,
        customer_name=cust_name,
        customer_phone=cust_phone,
        total_amount_cents=b.total_amount_cents,
        currency=b.currency,
        notes=b.notes,
        cancelled_at=b.cancelled_at,
        cancelled_by=b.cancelled_by,
        cancellation_reason=b.cancellation_reason,
        rescheduled_at=b.rescheduled_at,
        rescheduled_count=b.rescheduled_count or 0,
        treatment_package_id=b.treatment_package_id,
        parent_booking_id=b.parent_booking_id,
        followup_recommended_at=b.followup_recommended_at,
        created_at=b.created_at,
    )


@router.get("/", response_model=list[VendorBookingOut])
async def list_vendor_bookings(
    user: CurrentUser,
    db: DbSession,
    filter: Annotated[BookingFilter, Query()] = "upcoming",
    currency: Annotated[str | None, Query(min_length=3, max_length=3)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> list[VendorBookingOut]:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")

    customer = aliased(User)
    stmt = (
        select(Booking, Service.name, customer.full_name, customer.phone, customer.id)
        .join(Service, Service.id == Booking.service_id)
        .join(customer, customer.id == Booking.customer_id)
        .where(Booking.vendor_id == vendor.id, Booking.deleted_at.is_(None))
    )
    if currency:
        stmt = stmt.where(Booking.currency == currency.upper())

    now = datetime.utcnow()
    if filter == "upcoming":
        stmt = stmt.where(Booking.starts_at >= now).order_by(Booking.starts_at)
    elif filter == "past":
        stmt = stmt.where(Booking.starts_at < now).order_by(Booking.starts_at.desc())
    else:
        stmt = stmt.order_by(Booking.starts_at.desc())

    stmt = stmt.limit(limit)
    rows = (await db.execute(stmt)).all()

    return [
        VendorBookingOut(
            id=b.id,
            starts_at=b.starts_at,
            ends_at=b.ends_at,
            status=b.status,
            service_id=b.service_id,
            service_name=svc_name,
            customer_id=cust_id,
            customer_name=cust_name,
            customer_phone=cust_phone,
            total_amount_cents=b.total_amount_cents,
            currency=b.currency,
            notes=b.notes,
            cancelled_at=b.cancelled_at,
            cancelled_by=b.cancelled_by,
            cancellation_reason=b.cancellation_reason,
            rescheduled_at=b.rescheduled_at,
            rescheduled_count=b.rescheduled_count or 0,
            treatment_package_id=b.treatment_package_id,
            parent_booking_id=b.parent_booking_id,
            followup_recommended_at=b.followup_recommended_at,
            created_at=b.created_at,
        )
        for b, svc_name, cust_name, cust_phone, cust_id in rows
    ]


@router.post("/{booking_id}/cancel", response_model=VendorBookingOut)
async def cancel_booking(
    booking_id: UUID,
    user: CurrentUser,
    db: DbSession,
    payload: CancelBookingIn = Body(default_factory=CancelBookingIn),
) -> VendorBookingOut:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")

    booking = await db.scalar(
        select(Booking).where(
            Booking.id == booking_id,
            Booking.vendor_id == vendor.id,
            Booking.deleted_at.is_(None),
        )
    )
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    try:
        booking = await cancel_svc.cancel_booking_by_vendor(
            db, booking=booking, reason=payload.reason, actor_role="vendor"
        )
    except cancel_svc.BookingNotCancellable as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()

    # Re-fetch joined info for the response.
    customer = aliased(User)
    row = (
        await db.execute(
            select(Booking, Service.name, customer.full_name, customer.phone, customer.id)
            .join(Service, Service.id == Booking.service_id)
            .join(customer, customer.id == Booking.customer_id)
            .where(Booking.id == booking.id)
        )
    ).one()
    b, svc_name, cust_name, cust_phone, cust_id = row
    return VendorBookingOut(
        id=b.id,
        starts_at=b.starts_at,
        ends_at=b.ends_at,
        status=b.status,
        service_id=b.service_id,
        service_name=svc_name,
        customer_id=cust_id,
        customer_name=cust_name,
        customer_phone=cust_phone,
        total_amount_cents=b.total_amount_cents,
        currency=b.currency,
        notes=b.notes,
        cancelled_at=b.cancelled_at,
        cancelled_by=b.cancelled_by,
        cancellation_reason=b.cancellation_reason,
        rescheduled_at=b.rescheduled_at,
        rescheduled_count=b.rescheduled_count or 0,
        created_at=b.created_at,
    )


async def _my_booking_or_404(db, user, booking_id: UUID) -> Booking:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "No vendor profile for this user"
        )
    booking = await db.scalar(
        select(Booking).where(
            Booking.id == booking_id,
            Booking.vendor_id == vendor.id,
            Booking.deleted_at.is_(None),
        )
    )
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    return booking


@router.post("/{booking_id}/recommend-followup", response_model=VendorBookingOut)
async def recommend_followup(
    booking_id: UUID,
    payload: FollowUpRecommendIn,
    user: CurrentUser,
    db: DbSession,
) -> VendorBookingOut:
    booking = await _my_booking_or_404(db, user, booking_id)
    await booking_svc.recommend_followup(
        db, booking=booking, when=payload.recommended_at
    )
    await db.commit()
    return await _booking_out(db, booking.id)


@router.post("/{booking_id}/schedule-followup", response_model=VendorBookingOut)
async def schedule_followup(
    booking_id: UUID,
    payload: FollowUpScheduleIn,
    user: CurrentUser,
    db: DbSession,
) -> VendorBookingOut:
    parent = await _my_booking_or_404(db, user, booking_id)
    try:
        followup = await booking_svc.schedule_followup_by_vendor(
            db, parent=parent, starts_at=payload.starts_at, notes=payload.notes
        )
    except booking_svc.SlotUnavailable as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    except booking_svc.ServiceNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    await db.commit()
    return await _booking_out(db, followup.id)


@router.get("/stats", response_model=VendorBookingStats)
async def vendor_booking_stats(
    user: CurrentUser,
    db: DbSession,
    from_: Annotated[datetime | None, Query(alias="from")] = None,
    to: Annotated[datetime | None, Query()] = None,
    currency: Annotated[str | None, Query(min_length=3, max_length=3)] = None,
    location_id: Annotated[UUID | None, Query()] = None,
) -> VendorBookingStats:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")

    # ``base`` carries the vendor scope + the four optional filters. Date
    # filter is applied to ``starts_at`` (when the service happens) which is
    # the analytics-correct lens — booking ``created_at`` would just measure
    # marketing throughput.
    base = select(func.count(Booking.id)).where(
        Booking.vendor_id == vendor.id, Booking.deleted_at.is_(None)
    )
    if from_:
        base = base.where(Booking.starts_at >= from_)
    if to:
        base = base.where(Booking.starts_at <= to)
    if currency:
        base = base.where(Booking.currency == currency.upper())
    if location_id:
        base = base.where(Booking.location_id == location_id)

    now = datetime.utcnow()
    total = (await db.execute(base)).scalar_one()
    upcoming = (
        await db.execute(
            base.where(Booking.starts_at >= now, Booking.status != "cancelled")
        )
    ).scalar_one()
    completed = (
        await db.execute(base.where(Booking.status == "completed"))
    ).scalar_one()
    cancelled = (
        await db.execute(base.where(Booking.status == "cancelled"))
    ).scalar_one()
    cancelled_by_customer = (
        await db.execute(
            base.where(
                Booking.status == "cancelled", Booking.cancelled_by == "customer"
            )
        )
    ).scalar_one()
    cancelled_by_vendor = (
        await db.execute(
            base.where(
                Booking.status == "cancelled", Booking.cancelled_by == "vendor"
            )
        )
    ).scalar_one()
    no_show = (
        await db.execute(base.where(Booking.status == "no_show"))
    ).scalar_one()

    rate = (cancelled / total) if total else 0.0

    # Rating: compute from Reviews joined to Booking so the same filters
    # apply (location, currency, date window). Falls back to the cached
    # ``vendor.rating_avg`` only when no filters are in play.
    any_filter = bool(from_ or to or currency or location_id)
    if any_filter:
        rating_stmt = (
            select(func.avg(Review.rating), func.count(Review.id))
            .join(Booking, Booking.id == Review.booking_id)
            .where(
                Review.vendor_id == vendor.id,
                Review.deleted_at.is_(None),
                Booking.deleted_at.is_(None),
            )
        )
        if from_:
            rating_stmt = rating_stmt.where(Booking.starts_at >= from_)
        if to:
            rating_stmt = rating_stmt.where(Booking.starts_at <= to)
        if currency:
            rating_stmt = rating_stmt.where(Booking.currency == currency.upper())
        if location_id:
            rating_stmt = rating_stmt.where(Booking.location_id == location_id)
        avg_row, count_row = (await db.execute(rating_stmt)).one()
        rating_avg = float(avg_row) if avg_row is not None else None
        rating_count = int(count_row or 0)
    else:
        rating_avg = (
            float(vendor.rating_avg) if vendor.rating_avg is not None else None
        )
        rating_count = vendor.rating_count or 0

    return VendorBookingStats(
        total_bookings=total,
        upcoming_count=upcoming,
        completed_count=completed,
        cancelled_count=cancelled,
        cancelled_by_customer=cancelled_by_customer,
        cancelled_by_vendor=cancelled_by_vendor,
        no_show_count=no_show,
        cancellation_rate=round(rate, 4),
        rating_avg=round(rating_avg, 2) if rating_avg is not None else None,
        rating_count=rating_count,
    )


@router.get("/reviews", response_model=list[VendorReviewOut])
async def vendor_reviews(
    user: CurrentUser,
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    from_: Annotated[datetime | None, Query(alias="from")] = None,
    to: Annotated[datetime | None, Query()] = None,
    currency: Annotated[str | None, Query(min_length=3, max_length=3)] = None,
    location_id: Annotated[UUID | None, Query()] = None,
) -> list[VendorReviewOut]:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")

    customer = aliased(User)
    stmt = (
        select(Review, Service.name, customer.full_name)
        .join(Booking, Booking.id == Review.booking_id)
        .join(Service, Service.id == Booking.service_id)
        .join(customer, customer.id == Review.customer_id)
        .where(Review.vendor_id == vendor.id, Review.deleted_at.is_(None))
    )
    # Date filters apply to the booking date (when the service happened)
    # so reviews track the same window as the stats tiles.
    if from_:
        stmt = stmt.where(Booking.starts_at >= from_)
    if to:
        stmt = stmt.where(Booking.starts_at <= to)
    if currency:
        stmt = stmt.where(Booking.currency == currency.upper())
    if location_id:
        stmt = stmt.where(Booking.location_id == location_id)

    rows = (
        await db.execute(stmt.order_by(Review.created_at.desc()).limit(limit))
    ).all()

    return [
        VendorReviewOut(
            id=r.id,
            rating=r.rating,
            body=r.body,
            created_at=r.created_at,
            customer_name=cname,
            service_name=svc_name,
            booking_id=r.booking_id,
        )
        for r, svc_name, cname in rows
    ]
