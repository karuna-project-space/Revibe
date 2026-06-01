from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.booking import Booking
from app.db.models.service import Service
from app.db.models.vendor import Vendor, VendorLocation
from app.services import settings as settings_svc

# MVP business-hours model. Real product would store this per location per
# weekday. For now every vendor is open 9am–7pm in UTC, slot granularity 30min.
BUSINESS_OPEN = time(9, 0)
BUSINESS_CLOSE = time(19, 0)
SLOT_STEP_MINUTES = 30
BLOCKING_STATUSES = ("pending", "confirmed", "in_progress")


class BookingError(Exception):
    """Domain error in the booking flow."""


class VendorNotApproved(BookingError):
    pass


class ServiceNotFound(BookingError):
    pass


class SlotUnavailable(BookingError):
    pass


class RescheduleNotAllowed(BookingError):
    """Customer tried to reschedule too close to start, or booking is terminal."""


class NotAuthorized(BookingError):
    pass


class NoTreatmentSessions(BookingError):
    """Asked to pay with a treatment course but none usable for this service."""


class NoWellnessProgramSessions(BookingError):
    """Asked to pay with a wellness program but none usable for this service."""


def _utc_window_for_date(d: date) -> tuple[datetime, datetime]:
    start = datetime.combine(d, BUSINESS_OPEN, tzinfo=UTC)
    end = datetime.combine(d, BUSINESS_CLOSE, tzinfo=UTC)
    return start, end


async def available_slots(
    db: AsyncSession, *, vendor_id: UUID, service_id: UUID, d: date
) -> list[tuple[datetime, datetime]]:
    service = await db.scalar(
        select(Service).where(
            Service.id == service_id,
            Service.vendor_id == vendor_id,
            Service.is_active.is_(True),
            Service.deleted_at.is_(None),
        )
    )
    if service is None:
        raise ServiceNotFound("Service not found")

    open_at, close_at = _utc_window_for_date(d)
    duration = timedelta(minutes=service.duration_minutes)
    step = timedelta(minutes=SLOT_STEP_MINUTES)

    existing = list(
        await db.scalars(
            select(Booking).where(
                Booking.vendor_id == vendor_id,
                Booking.status.in_(BLOCKING_STATUSES),
                Booking.deleted_at.is_(None),
                Booking.starts_at < close_at,
                Booking.ends_at > open_at,
            )
        )
    )

    slots: list[tuple[datetime, datetime]] = []
    cursor = open_at
    now = datetime.now(UTC)
    while cursor + duration <= close_at:
        if cursor < now:
            cursor += step
            continue
        slot_end = cursor + duration
        if not any(b.starts_at < slot_end and b.ends_at > cursor for b in existing):
            slots.append((cursor, slot_end))
        cursor += step

    return slots


async def create_booking(
    db: AsyncSession,
    *,
    customer_id: UUID,
    vendor_id: UUID,
    service_id: UUID,
    starts_at: datetime,
    notes: str | None = None,
    promo_code: str | None = None,
    gift_card_code: str | None = None,
    use_treatment_package: bool = False,
    treatment_package_id: UUID | None = None,
    use_wellness_program: bool = False,
    parent_booking_id: UUID | None = None,
) -> Booking:
    vendor = await db.scalar(
        select(Vendor).where(
            Vendor.id == vendor_id,
            Vendor.status == "approved",
            Vendor.deleted_at.is_(None),
        )
    )
    if vendor is None:
        raise VendorNotApproved("Vendor not bookable")

    service = await db.scalar(
        select(Service).where(
            Service.id == service_id,
            Service.vendor_id == vendor_id,
            Service.is_active.is_(True),
            Service.deleted_at.is_(None),
        )
    )
    if service is None:
        raise ServiceNotFound("Service not found")

    if starts_at.tzinfo is None:
        starts_at = starts_at.replace(tzinfo=UTC)

    ends_at = starts_at + timedelta(minutes=service.duration_minutes)

    open_at, close_at = _utc_window_for_date(starts_at.date())
    if starts_at < open_at or ends_at > close_at:
        raise SlotUnavailable("Slot outside business hours")
    if starts_at < datetime.now(UTC):
        raise SlotUnavailable("Slot is in the past")

    conflict = await db.scalar(
        select(Booking.id).where(
            Booking.vendor_id == vendor_id,
            Booking.status.in_(BLOCKING_STATUSES),
            Booking.deleted_at.is_(None),
            Booking.starts_at < ends_at,
            Booking.ends_at > starts_at,
        )
    )
    if conflict is not None:
        raise SlotUnavailable("That slot was just taken")

    primary_location = await db.scalar(
        select(VendorLocation.id).where(
            VendorLocation.vendor_id == vendor_id,
            VendorLocation.is_primary.is_(True),
            VendorLocation.deleted_at.is_(None),
        )
    )

    # Validate a follow-up link, if supplied (must be a booking of the same
    # customer at the same vendor).
    if parent_booking_id is not None:
        parent_ok = await db.scalar(
            select(Booking.id).where(
                Booking.id == parent_booking_id,
                Booking.customer_id == customer_id,
                Booking.vendor_id == vendor_id,
                Booking.deleted_at.is_(None),
            )
        )
        if parent_ok is None:
            parent_booking_id = None  # ignore a bad link rather than fail

    # ---- Treatment-package (prepaid course) path -------------------------
    # When the customer redeems a course, the session is prepaid: total is 0
    # and we skip promo / gift-card / late-fee resolution entirely.
    from app.services import treatment as treatment_svc

    if use_treatment_package or treatment_package_id is not None:
        wallet = await treatment_svc.find_usable_wallet(
            db,
            customer_id=customer_id,
            vendor_id=vendor_id,
            service_id=service_id,
            preferred_id=treatment_package_id,
        )
        if wallet is None:
            raise NoTreatmentSessions(
                "No active treatment course for this service"
            )
        booking = Booking(
            customer_id=customer_id,
            vendor_id=vendor_id,
            service_id=service_id,
            location_id=primary_location,
            starts_at=starts_at,
            ends_at=ends_at,
            status="confirmed",
            subtotal_amount_cents=service.price_amount_cents,
            discount_amount_cents=0,
            total_amount_cents=0,
            currency=service.price_currency,
            notes=notes,
            treatment_package_id=wallet.id,
            parent_booking_id=parent_booking_id,
        )
        db.add(booking)
        await db.flush()
        await treatment_svc.redeem_session(db, wallet=wallet)
        return booking

    # ---- Wellness-program (multi-service bundle) path --------------------
    # Same prepaid mechanics, but the credit pool is one per service inside
    # a purchased program. We pick the soonest-expiring active pool for the
    # requested service.
    from app.services import wellness_program as wp_svc

    if use_wellness_program:
        credit = await wp_svc.find_usable_credit(
            db,
            customer_id=customer_id,
            vendor_id=vendor_id,
            service_id=service_id,
        )
        if credit is None:
            raise NoWellnessProgramSessions(
                "No active wellness program covers this service"
            )
        booking = Booking(
            customer_id=customer_id,
            vendor_id=vendor_id,
            service_id=service_id,
            location_id=primary_location,
            starts_at=starts_at,
            ends_at=ends_at,
            status="confirmed",
            subtotal_amount_cents=service.price_amount_cents,
            discount_amount_cents=0,
            total_amount_cents=0,
            currency=service.price_currency,
            notes=notes,
            wellness_program_credit_id=credit.id,
            parent_booking_id=parent_booking_id,
        )
        db.add(booking)
        await db.flush()
        await wp_svc.redeem_credit(db, credit=credit)
        return booking

    # Resolve a promotion (explicit code wins; otherwise best codeless auto-promo)
    from app.services import promotion as promo_svc  # local to avoid cycle

    subtotal = service.price_amount_cents
    resolved = await promo_svc.resolve_for_booking(
        db,
        vendor_id=vendor_id,
        service_id=service_id,
        customer_id=customer_id,
        subtotal_cents=subtotal,
        promo_code=promo_code,
    )

    discount = resolved.discount_amount_cents if resolved else 0
    post_promo_total = subtotal - discount

    # Resolve a gift card (applied after promo, up to the remaining balance)
    from app.services import gift_card as gc_svc

    # Apply pending late-cancellation fees (same currency only) BEFORE gift
    # card so the gift card can offset them.
    from app.services import cancellation as cancel_svc

    late_fee_total, pending_fee_rows = await cancel_svc.apply_pending_fees_to_booking(
        db, customer_id=customer_id, currency=service.price_currency
    )
    pre_giftcard_total = post_promo_total + late_fee_total

    gc_resolved = await gc_svc.resolve_for_booking(
        db,
        vendor_id=vendor_id,
        amount_due_cents=pre_giftcard_total,
        gift_card_code=gift_card_code,
    )
    gift_card_redeemed = gc_resolved.amount_to_apply_cents if gc_resolved else 0

    booking = Booking(
        customer_id=customer_id,
        vendor_id=vendor_id,
        service_id=service_id,
        location_id=primary_location,
        starts_at=starts_at,
        ends_at=ends_at,
        status="confirmed",
        subtotal_amount_cents=subtotal,
        discount_amount_cents=discount,
        total_amount_cents=pre_giftcard_total,
        currency=service.price_currency,
        notes=notes,
        promotion_id=resolved.promotion.id if resolved else None,
        gift_card_id=gc_resolved.gift_card.id if gc_resolved else None,
        gift_card_redeemed_cents=gift_card_redeemed,
        late_fee_amount_cents=late_fee_total,
        parent_booking_id=parent_booking_id,
    )
    db.add(booking)
    await db.flush()

    if pending_fee_rows:
        cancel_svc.mark_fees_applied(pending_fee_rows, booking.id)
        await db.flush()

    if gc_resolved is not None:
        await gc_svc.record_redemption(
            db,
            gift_card=gc_resolved.gift_card,
            booking_id=booking.id,
            amount_cents=gift_card_redeemed,
        )

    if resolved is not None:
        await promo_svc.record_redemption(
            db,
            promotion=resolved.promotion,
            customer_id=customer_id,
            booking_id=booking.id,
            amount_discounted_cents=discount,
        )

    return booking


async def recommend_followup(
    db: AsyncSession, *, booking: Booking, when: datetime | None
) -> Booking:
    """Clinic suggests a follow-up date for this visit (a customer prompt)."""
    if when is not None and when.tzinfo is None:
        when = when.replace(tzinfo=UTC)
    booking.followup_recommended_at = when
    await db.flush()
    return booking


async def schedule_followup_by_vendor(
    db: AsyncSession, *, parent: Booking, starts_at: datetime, notes: str | None = None
) -> Booking:
    """Clinic books a complimentary follow-up for the same customer + service,
    linked to ``parent``. Total is 0 (a courtesy follow-up)."""
    service = await db.scalar(
        select(Service).where(Service.id == parent.service_id)
    )
    if service is None:
        raise ServiceNotFound("Service not found")

    if starts_at.tzinfo is None:
        starts_at = starts_at.replace(tzinfo=UTC)
    ends_at = starts_at + timedelta(minutes=service.duration_minutes)

    open_at, close_at = _utc_window_for_date(starts_at.date())
    if starts_at < open_at or ends_at > close_at:
        raise SlotUnavailable("Slot outside business hours")
    if starts_at < datetime.now(UTC):
        raise SlotUnavailable("Slot is in the past")

    conflict = await db.scalar(
        select(Booking.id).where(
            Booking.vendor_id == parent.vendor_id,
            Booking.status.in_(BLOCKING_STATUSES),
            Booking.deleted_at.is_(None),
            Booking.starts_at < ends_at,
            Booking.ends_at > starts_at,
        )
    )
    if conflict is not None:
        raise SlotUnavailable("That slot was just taken")

    booking = Booking(
        customer_id=parent.customer_id,
        vendor_id=parent.vendor_id,
        service_id=parent.service_id,
        location_id=parent.location_id,
        starts_at=starts_at,
        ends_at=ends_at,
        status="confirmed",
        subtotal_amount_cents=service.price_amount_cents,
        discount_amount_cents=0,
        total_amount_cents=0,
        currency=service.price_currency,
        notes=notes,
        parent_booking_id=parent.id,
    )
    db.add(booking)
    await db.flush()
    return booking


TERMINAL_STATUSES = {"cancelled", "completed", "no_show"}


def _hours_until(starts_at: datetime, now: datetime | None = None) -> float:
    now = now or datetime.now(UTC)
    if starts_at.tzinfo is None:
        starts_at = starts_at.replace(tzinfo=UTC)
    return (starts_at - now).total_seconds() / 3600


async def can_reschedule(
    db: AsyncSession, booking: Booking
) -> tuple[bool, int, float]:
    """(can_reschedule, cutoff_hours, hours_until_start)."""
    s = await settings_svc.get_settings(db)
    if booking.status in TERMINAL_STATUSES:
        return False, s.free_cancellation_hours, _hours_until(booking.starts_at)
    hours = _hours_until(booking.starts_at)
    return (
        hours >= s.free_cancellation_hours,
        s.free_cancellation_hours,
        hours,
    )


async def reschedule_booking_by_customer(
    db: AsyncSession,
    *,
    booking: Booking,
    customer_id: UUID,
    new_starts_at: datetime,
) -> Booking:
    if booking.customer_id != customer_id:
        raise NotAuthorized("Not your booking")
    if booking.status in TERMINAL_STATUSES:
        raise RescheduleNotAllowed(
            f"Cannot reschedule a booking in status '{booking.status}'"
        )

    s = await settings_svc.get_settings(db)
    if _hours_until(booking.starts_at) < s.free_cancellation_hours:
        raise RescheduleNotAllowed(
            f"Reschedule cutoff is {s.free_cancellation_hours}h before the booking"
        )

    if new_starts_at.tzinfo is None:
        new_starts_at = new_starts_at.replace(tzinfo=UTC)
    if new_starts_at < datetime.now(UTC):
        raise SlotUnavailable("New slot is in the past")

    # Reload the service so we have the latest duration.
    service = await db.scalar(
        select(Service).where(
            Service.id == booking.service_id,
            Service.is_active.is_(True),
            Service.deleted_at.is_(None),
        )
    )
    if service is None:
        raise ServiceNotFound("Service is no longer available")
    new_ends_at = new_starts_at + timedelta(minutes=service.duration_minutes)

    open_at, close_at = _utc_window_for_date(new_starts_at.date())
    if new_starts_at < open_at or new_ends_at > close_at:
        raise SlotUnavailable("Slot outside business hours")

    conflict = await db.scalar(
        select(Booking.id).where(
            Booking.vendor_id == booking.vendor_id,
            Booking.id != booking.id,
            Booking.status.in_(BLOCKING_STATUSES),
            Booking.deleted_at.is_(None),
            Booking.starts_at < new_ends_at,
            Booking.ends_at > new_starts_at,
        )
    )
    if conflict is not None:
        raise SlotUnavailable("That slot was just taken")

    booking.starts_at = new_starts_at
    booking.ends_at = new_ends_at
    booking.rescheduled_at = datetime.now(UTC)
    booking.rescheduled_count = (booking.rescheduled_count or 0) + 1
    await db.flush()
    return booking
