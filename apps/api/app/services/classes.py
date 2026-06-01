"""Group classes, schedules, sessions, packages, and class bookings.

Booking a class never moves money: a customer attends by spending credits
from a purchased package, or because they hold an active membership with the
vendor. All datetimes are UTC.
"""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.subscription import Subscription
from app.db.models.vendor_class import (
    CustomerClassPackage,
    VendorClassBooking,
    VendorClassPackage,
    VendorClassScheduleRule,
    VendorClassSession,
    VendorClassTemplate,
)

GENERATE_DEFAULT_WEEKS = 4
GENERATE_MAX_WEEKS = 12


class ClassError(Exception):
    pass


class ClassNotFound(ClassError):
    pass


class SessionFull(ClassError):
    pass


class AlreadyBooked(ClassError):
    pass


class NoCreditsAvailable(ClassError):
    pass


class NoActiveMembership(ClassError):
    pass


class SessionNotBookable(ClassError):
    pass


# ---- Templates ----------------------------------------------------------


async def list_templates(
    db: AsyncSession, vendor_id: UUID, *, active_only: bool = False
) -> list[VendorClassTemplate]:
    stmt = select(VendorClassTemplate).where(
        VendorClassTemplate.vendor_id == vendor_id,
        VendorClassTemplate.deleted_at.is_(None),
    )
    if active_only:
        stmt = stmt.where(VendorClassTemplate.is_active.is_(True))
    stmt = stmt.order_by(VendorClassTemplate.created_at)
    return list(await db.scalars(stmt))


async def get_template_for_vendor(
    db: AsyncSession, vendor_id: UUID, template_id: UUID
) -> VendorClassTemplate | None:
    return await db.scalar(
        select(VendorClassTemplate).where(
            VendorClassTemplate.id == template_id,
            VendorClassTemplate.vendor_id == vendor_id,
            VendorClassTemplate.deleted_at.is_(None),
        )
    )


async def create_template(
    db: AsyncSession, *, vendor_id: UUID, payload
) -> VendorClassTemplate:
    t = VendorClassTemplate(
        vendor_id=vendor_id,
        location_id=payload.location_id,
        instructor_staff_id=payload.instructor_staff_id,
        title=payload.title,
        description=payload.description,
        class_type=payload.class_type,
        capacity=payload.capacity,
        duration_minutes=payload.duration_minutes,
        credit_cost=payload.credit_cost,
        membership_eligible=payload.membership_eligible,
        is_active=payload.is_active,
    )
    db.add(t)
    await db.flush()
    return t


async def update_template(
    db: AsyncSession, *, template: VendorClassTemplate, payload
) -> VendorClassTemplate:
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(template, field, value)
    await db.flush()
    return template


async def delete_template(
    db: AsyncSession, *, template: VendorClassTemplate
) -> None:
    template.deleted_at = datetime.now(UTC)
    template.is_active = False
    await db.flush()


# ---- Schedule rules -----------------------------------------------------


async def list_rules(
    db: AsyncSession, template_id: UUID
) -> list[VendorClassScheduleRule]:
    return list(
        await db.scalars(
            select(VendorClassScheduleRule)
            .where(VendorClassScheduleRule.template_id == template_id)
            .order_by(
                VendorClassScheduleRule.day_of_week,
                VendorClassScheduleRule.start_time,
            )
        )
    )


async def replace_rules(
    db: AsyncSession, *, template: VendorClassTemplate, rules
) -> list[VendorClassScheduleRule]:
    """Replace the full weekly schedule for a template."""
    existing = await list_rules(db, template.id)
    for r in existing:
        await db.delete(r)
    await db.flush()

    seen: set[tuple[int, str]] = set()
    rows: list[VendorClassScheduleRule] = []
    for item in rules:
        key = (item.day_of_week, item.start_time.isoformat())
        if key in seen:
            continue
        seen.add(key)
        rows.append(
            VendorClassScheduleRule(
                template_id=template.id,
                day_of_week=item.day_of_week,
                start_time=item.start_time,
            )
        )
    db.add_all(rows)
    await db.flush()
    return rows


# ---- Session generation -------------------------------------------------


async def generate_sessions(
    db: AsyncSession,
    *,
    template: VendorClassTemplate,
    weeks_ahead: int = GENERATE_DEFAULT_WEEKS,
) -> list[VendorClassSession]:
    """Materialise dated sessions from the template's recurrence rules.

    Idempotent: a session already existing for a (template, starts_at) is
    skipped (enforced by a unique constraint + an in-memory check).
    """
    weeks_ahead = max(1, min(weeks_ahead, GENERATE_MAX_WEEKS))
    rules = await list_rules(db, template.id)
    if not rules:
        return []

    now = datetime.now(UTC)
    horizon = now + timedelta(weeks=weeks_ahead)

    existing_starts = set(
        await db.scalars(
            select(VendorClassSession.starts_at).where(
                VendorClassSession.template_id == template.id
            )
        )
    )

    created: list[VendorClassSession] = []
    by_dow: dict[int, list] = {}
    for r in rules:
        by_dow.setdefault(r.day_of_week, []).append(r.start_time)

    day = now.date()
    end_day = horizon.date()
    while day <= end_day:
        for start_time in by_dow.get(day.weekday(), []):
            starts_at = datetime.combine(day, start_time, tzinfo=UTC)
            if starts_at <= now or starts_at > horizon:
                continue
            if starts_at in existing_starts:
                continue
            ends_at = starts_at + timedelta(minutes=template.duration_minutes)
            session = VendorClassSession(
                template_id=template.id,
                vendor_id=template.vendor_id,
                location_id=template.location_id,
                instructor_staff_id=template.instructor_staff_id,
                title=template.title,
                class_type=template.class_type,
                starts_at=starts_at,
                ends_at=ends_at,
                capacity=template.capacity,
                booked_count=0,
                status="scheduled",
            )
            db.add(session)
            created.append(session)
            existing_starts.add(starts_at)
        day += timedelta(days=1)

    await db.flush()
    return created


# ---- Sessions -----------------------------------------------------------


async def list_sessions(
    db: AsyncSession,
    vendor_id: UUID,
    *,
    upcoming_only: bool = True,
    template_id: UUID | None = None,
    location_id: UUID | None = None,
) -> list[VendorClassSession]:
    stmt = select(VendorClassSession).where(
        VendorClassSession.vendor_id == vendor_id,
        VendorClassSession.deleted_at.is_(None),
    )
    if upcoming_only:
        stmt = stmt.where(
            VendorClassSession.starts_at >= datetime.now(UTC),
            VendorClassSession.status == "scheduled",
        )
    if template_id is not None:
        stmt = stmt.where(VendorClassSession.template_id == template_id)
    if location_id is not None:
        stmt = stmt.where(VendorClassSession.location_id == location_id)
    stmt = stmt.order_by(VendorClassSession.starts_at)
    return list(await db.scalars(stmt))


async def get_session(
    db: AsyncSession, session_id: UUID
) -> VendorClassSession | None:
    return await db.scalar(
        select(VendorClassSession).where(
            VendorClassSession.id == session_id,
            VendorClassSession.deleted_at.is_(None),
        )
    )


async def get_session_for_vendor(
    db: AsyncSession, vendor_id: UUID, session_id: UUID
) -> VendorClassSession | None:
    return await db.scalar(
        select(VendorClassSession).where(
            VendorClassSession.id == session_id,
            VendorClassSession.vendor_id == vendor_id,
            VendorClassSession.deleted_at.is_(None),
        )
    )


async def cancel_session(
    db: AsyncSession, *, session: VendorClassSession
) -> None:
    """Cancel a session and refund credits to anyone who booked with a pack."""
    session.status = "cancelled"
    bookings = list(
        await db.scalars(
            select(VendorClassBooking).where(
                VendorClassBooking.session_id == session.id,
                VendorClassBooking.status == "booked",
            )
        )
    )
    for b in bookings:
        await _refund_booking(db, b)
        b.status = "cancelled"
    session.booked_count = 0
    await db.flush()


async def session_roster(
    db: AsyncSession, session_id: UUID
) -> list[VendorClassBooking]:
    return list(
        await db.scalars(
            select(VendorClassBooking)
            .where(
                VendorClassBooking.session_id == session_id,
                VendorClassBooking.status.in_(("booked", "attended")),
            )
            .order_by(VendorClassBooking.created_at)
        )
    )


# ---- Packages (vendor offerings) ----------------------------------------


async def list_packages(
    db: AsyncSession, vendor_id: UUID, *, active_only: bool = False
) -> list[VendorClassPackage]:
    stmt = select(VendorClassPackage).where(
        VendorClassPackage.vendor_id == vendor_id,
        VendorClassPackage.deleted_at.is_(None),
    )
    if active_only:
        stmt = stmt.where(VendorClassPackage.is_active.is_(True))
    stmt = stmt.order_by(VendorClassPackage.credit_count)
    return list(await db.scalars(stmt))


async def get_package_for_vendor(
    db: AsyncSession, vendor_id: UUID, package_id: UUID
) -> VendorClassPackage | None:
    return await db.scalar(
        select(VendorClassPackage).where(
            VendorClassPackage.id == package_id,
            VendorClassPackage.vendor_id == vendor_id,
            VendorClassPackage.deleted_at.is_(None),
        )
    )


async def get_package(
    db: AsyncSession, package_id: UUID
) -> VendorClassPackage | None:
    return await db.scalar(
        select(VendorClassPackage).where(
            VendorClassPackage.id == package_id,
            VendorClassPackage.deleted_at.is_(None),
        )
    )


async def create_package(
    db: AsyncSession, *, vendor_id: UUID, payload
) -> VendorClassPackage:
    p = VendorClassPackage(
        vendor_id=vendor_id,
        name=payload.name,
        description=payload.description,
        credit_count=payload.credit_count,
        price_amount_cents=payload.price_amount_cents,
        price_currency=payload.price_currency,
        validity_days=payload.validity_days,
        is_active=payload.is_active,
    )
    db.add(p)
    await db.flush()
    return p


async def update_package(
    db: AsyncSession, *, package: VendorClassPackage, payload
) -> VendorClassPackage:
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(package, field, value)
    await db.flush()
    return package


async def delete_package(
    db: AsyncSession, *, package: VendorClassPackage
) -> None:
    package.deleted_at = datetime.now(UTC)
    package.is_active = False
    await db.flush()


# ---- Customer packages (purchased wallets) ------------------------------


async def purchase_package(
    db: AsyncSession, *, customer_id: UUID, package: VendorClassPackage
) -> CustomerClassPackage:
    now = datetime.now(UTC)
    cp = CustomerClassPackage(
        customer_id=customer_id,
        vendor_id=package.vendor_id,
        package_id=package.id,
        credits_total=package.credit_count,
        credits_remaining=package.credit_count,
        purchased_at=now,
        expires_at=now + timedelta(days=package.validity_days),
        status="active",
    )
    db.add(cp)
    await db.flush()
    return cp


async def list_customer_packages(
    db: AsyncSession,
    customer_id: UUID,
    *,
    vendor_id: UUID | None = None,
    active_only: bool = False,
) -> list[CustomerClassPackage]:
    stmt = select(CustomerClassPackage).where(
        CustomerClassPackage.customer_id == customer_id,
        CustomerClassPackage.deleted_at.is_(None),
    )
    if vendor_id is not None:
        stmt = stmt.where(CustomerClassPackage.vendor_id == vendor_id)
    if active_only:
        stmt = stmt.where(
            CustomerClassPackage.status == "active",
            CustomerClassPackage.credits_remaining > 0,
            CustomerClassPackage.expires_at > datetime.now(UTC),
        )
    stmt = stmt.order_by(CustomerClassPackage.expires_at)
    return list(await db.scalars(stmt))


def _refresh_package_status(cp: CustomerClassPackage) -> None:
    now = datetime.now(UTC)
    if cp.expires_at <= now:
        cp.status = "expired"
    elif cp.credits_remaining <= 0:
        cp.status = "depleted"
    else:
        cp.status = "active"


# ---- Booking ------------------------------------------------------------


async def _active_subscription(
    db: AsyncSession, customer_id: UUID, vendor_id: UUID
) -> Subscription | None:
    return await db.scalar(
        select(Subscription).where(
            Subscription.customer_id == customer_id,
            Subscription.vendor_id == vendor_id,
            Subscription.status.in_(("trialing", "active", "past_due")),
            Subscription.current_period_end > datetime.now(UTC),
        )
    )


async def _existing_active_booking(
    db: AsyncSession, session_id: UUID, customer_id: UUID
) -> VendorClassBooking | None:
    return await db.scalar(
        select(VendorClassBooking).where(
            VendorClassBooking.session_id == session_id,
            VendorClassBooking.customer_id == customer_id,
            VendorClassBooking.status.in_(("booked", "attended")),
        )
    )


async def _pick_package(
    db: AsyncSession,
    *,
    customer_id: UUID,
    vendor_id: UUID,
    cost: int,
    preferred_id: UUID | None,
) -> CustomerClassPackage:
    """Choose a usable package wallet — the preferred one or the soonest to
    expire with enough credits."""
    wallets = await list_customer_packages(
        db, customer_id, vendor_id=vendor_id, active_only=True
    )
    usable = [w for w in wallets if w.credits_remaining >= cost]
    if not usable:
        raise NoCreditsAvailable(
            "No active class package with enough credits for this vendor"
        )
    if preferred_id is not None:
        for w in usable:
            if w.id == preferred_id:
                return w
        raise NoCreditsAvailable(
            "The chosen package can't cover this class"
        )
    return usable[0]  # soonest to expire (list ordered by expires_at)


async def book_class(
    db: AsyncSession,
    *,
    session: VendorClassSession,
    customer_id: UUID,
    payment_method: str,
    customer_package_id: UUID | None = None,
) -> VendorClassBooking:
    if session.status != "scheduled" or session.starts_at <= datetime.now(UTC):
        raise SessionNotBookable("This class is not open for booking")
    if await _existing_active_booking(db, session.id, customer_id):
        raise AlreadyBooked("You're already booked into this class")
    if session.booked_count >= session.capacity:
        raise SessionFull("This class is full")

    booking = VendorClassBooking(
        session_id=session.id,
        customer_id=customer_id,
        vendor_id=session.vendor_id,
        payment_method=payment_method,
        status="booked",
    )

    if payment_method == "package":
        template = await db.scalar(
            select(VendorClassTemplate).where(
                VendorClassTemplate.id == session.template_id
            )
        )
        cost = template.credit_cost if template else 1
        wallet = await _pick_package(
            db,
            customer_id=customer_id,
            vendor_id=session.vendor_id,
            cost=cost,
            preferred_id=customer_package_id,
        )
        wallet.credits_remaining -= cost
        _refresh_package_status(wallet)
        booking.customer_package_id = wallet.id
        booking.credits_spent = cost
    elif payment_method == "membership":
        sub = await _active_subscription(db, customer_id, session.vendor_id)
        if sub is None:
            raise NoActiveMembership(
                "An active membership with this vendor is required"
            )
        booking.subscription_id = sub.id
    else:  # pragma: no cover - schema validates earlier
        raise ClassError(f"Unknown payment method '{payment_method}'")

    session.booked_count += 1
    db.add(booking)
    await db.flush()
    return booking


async def _refund_booking(
    db: AsyncSession, booking: VendorClassBooking
) -> None:
    if booking.payment_method == "package" and booking.customer_package_id:
        wallet = await db.scalar(
            select(CustomerClassPackage).where(
                CustomerClassPackage.id == booking.customer_package_id
            )
        )
        if wallet is not None and booking.credits_spent:
            wallet.credits_remaining += booking.credits_spent
            _refresh_package_status(wallet)


async def get_booking_for_customer(
    db: AsyncSession, customer_id: UUID, booking_id: UUID
) -> VendorClassBooking | None:
    return await db.scalar(
        select(VendorClassBooking).where(
            VendorClassBooking.id == booking_id,
            VendorClassBooking.customer_id == customer_id,
        )
    )


async def cancel_booking(
    db: AsyncSession, *, booking: VendorClassBooking
) -> None:
    if booking.status != "booked":
        raise SessionNotBookable("This booking can't be cancelled")
    session = await get_session(db, booking.session_id)
    await _refund_booking(db, booking)
    booking.status = "cancelled"
    if session is not None and session.booked_count > 0:
        session.booked_count -= 1
    await db.flush()


async def list_my_bookings(
    db: AsyncSession,
    customer_id: UUID,
    *,
    upcoming_only: bool = False,
) -> list[tuple[VendorClassBooking, VendorClassSession]]:
    stmt = (
        select(VendorClassBooking, VendorClassSession)
        .join(
            VendorClassSession,
            VendorClassSession.id == VendorClassBooking.session_id,
        )
        .where(VendorClassBooking.customer_id == customer_id)
    )
    if upcoming_only:
        stmt = stmt.where(
            VendorClassSession.starts_at >= datetime.now(UTC),
            VendorClassBooking.status == "booked",
        )
    stmt = stmt.order_by(VendorClassSession.starts_at)
    rows = await db.execute(stmt)
    return [(b, s) for b, s in rows.all()]
