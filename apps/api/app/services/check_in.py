"""Gym / fitness member check-ins.

A check-in is only valid against an active membership with the vendor. The
service rate-limits a customer to one check-in per ``MIN_GAP_HOURS`` so a
tap-happy mobile button can't pile up duplicates.
"""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.check_in import GymCheckIn
from app.db.models.subscription import Subscription, SubscriptionPlan
from app.db.models.user import User
from app.db.models.vendor import VendorLocation

MIN_GAP_HOURS = 4


class CheckInError(Exception):
    pass


class NoActiveMembership(CheckInError):
    pass


class AlreadyCheckedInRecently(CheckInError):
    pass


async def _active_subscription(
    db: AsyncSession, customer_id: UUID, vendor_id: UUID
) -> Subscription | None:
    return await db.scalar(
        select(Subscription).where(
            Subscription.customer_id == customer_id,
            Subscription.vendor_id == vendor_id,
            Subscription.status.in_(("trialing", "active", "past_due")),
            Subscription.current_period_end > datetime.now(UTC),
            Subscription.deleted_at.is_(None),
        )
    )


async def _primary_location_id(db: AsyncSession, vendor_id: UUID) -> UUID | None:
    return await db.scalar(
        select(VendorLocation.id).where(
            VendorLocation.vendor_id == vendor_id,
            VendorLocation.is_primary.is_(True),
            VendorLocation.deleted_at.is_(None),
        )
    )


async def record_check_in(
    db: AsyncSession,
    *,
    customer_id: UUID,
    vendor_id: UUID,
    source: str = "self",
    location_id: UUID | None = None,
) -> GymCheckIn:
    sub = await _active_subscription(db, customer_id, vendor_id)
    if sub is None:
        raise NoActiveMembership(
            "An active membership is required to check in"
        )

    now = datetime.now(UTC)
    recent = await db.scalar(
        select(GymCheckIn).where(
            GymCheckIn.customer_id == customer_id,
            GymCheckIn.vendor_id == vendor_id,
            GymCheckIn.checked_in_at > now - timedelta(hours=MIN_GAP_HOURS),
            GymCheckIn.deleted_at.is_(None),
        )
    )
    if recent is not None:
        raise AlreadyCheckedInRecently(
            f"Already checked in within the last {MIN_GAP_HOURS}h"
        )

    if location_id is None:
        location_id = await _primary_location_id(db, vendor_id)

    ci = GymCheckIn(
        customer_id=customer_id,
        vendor_id=vendor_id,
        location_id=location_id,
        subscription_id=sub.id,
        checked_in_at=now,
        source=source,
    )
    db.add(ci)
    await db.flush()
    return ci


async def record_check_out(
    db: AsyncSession, *, check_in: GymCheckIn
) -> GymCheckIn:
    check_in.checked_out_at = datetime.now(UTC)
    await db.flush()
    return check_in


async def list_for_vendor(
    db: AsyncSession,
    vendor_id: UUID,
    *,
    since: datetime | None = None,
    limit: int = 100,
) -> list[GymCheckIn]:
    stmt = select(GymCheckIn).where(
        GymCheckIn.vendor_id == vendor_id,
        GymCheckIn.deleted_at.is_(None),
    )
    if since is not None:
        stmt = stmt.where(GymCheckIn.checked_in_at >= since)
    stmt = stmt.order_by(desc(GymCheckIn.checked_in_at)).limit(limit)
    return list(await db.scalars(stmt))


async def list_for_customer(
    db: AsyncSession, customer_id: UUID, *, limit: int = 50
) -> list[GymCheckIn]:
    return list(
        await db.scalars(
            select(GymCheckIn)
            .where(
                GymCheckIn.customer_id == customer_id,
                GymCheckIn.deleted_at.is_(None),
            )
            .order_by(desc(GymCheckIn.checked_in_at))
            .limit(limit)
        )
    )


# ---- Member roster (active subs + their visit aggregates) --------------


async def members_for_vendor(
    db: AsyncSession, vendor_id: UUID
) -> list[dict]:
    """Active subscribers + plan + last check-in + lifetime check-ins."""
    rows = (
        await db.execute(
            select(
                Subscription,
                SubscriptionPlan,
                User.full_name,
                User.phone,
                func.max(GymCheckIn.checked_in_at).label("last_check_in"),
                func.count(GymCheckIn.id).label("visit_count"),
            )
            .join(SubscriptionPlan, SubscriptionPlan.id == Subscription.plan_id)
            .join(User, User.id == Subscription.customer_id)
            .outerjoin(
                GymCheckIn,
                (GymCheckIn.customer_id == Subscription.customer_id)
                & (GymCheckIn.vendor_id == vendor_id)
                & (GymCheckIn.deleted_at.is_(None)),
            )
            .where(
                Subscription.vendor_id == vendor_id,
                Subscription.status.in_(("trialing", "active", "past_due")),
                Subscription.deleted_at.is_(None),
            )
            .group_by(Subscription.id, SubscriptionPlan.id, User.full_name, User.phone)
            .order_by(desc("last_check_in"))
        )
    ).all()
    return [
        {
            "subscription": sub,
            "plan_name": plan.name,
            "plan_price_cents": plan.price_amount_cents,
            "plan_currency": plan.price_currency,
            "customer_name": full_name,
            "customer_phone": phone,
            "last_check_in_at": last_ci,
            "visit_count": visits,
        }
        for sub, plan, full_name, phone, last_ci, visits in rows
    ]


async def stats_for_vendor(
    db: AsyncSession, vendor_id: UUID, *, days: int = 7
) -> dict:
    now = datetime.now(UTC)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    week_start = today_start - timedelta(days=days - 1)

    today_count = (
        await db.scalar(
            select(func.count(GymCheckIn.id)).where(
                GymCheckIn.vendor_id == vendor_id,
                GymCheckIn.checked_in_at >= today_start,
                GymCheckIn.deleted_at.is_(None),
            )
        )
    ) or 0
    week_count = (
        await db.scalar(
            select(func.count(GymCheckIn.id)).where(
                GymCheckIn.vendor_id == vendor_id,
                GymCheckIn.checked_in_at >= week_start,
                GymCheckIn.deleted_at.is_(None),
            )
        )
    ) or 0
    distinct_members = (
        await db.scalar(
            select(func.count(func.distinct(GymCheckIn.customer_id))).where(
                GymCheckIn.vendor_id == vendor_id,
                GymCheckIn.checked_in_at >= week_start,
                GymCheckIn.deleted_at.is_(None),
            )
        )
    ) or 0
    return {
        "today_count": today_count,
        "window_days": days,
        "window_count": week_count,
        "distinct_members": distinct_members,
    }
