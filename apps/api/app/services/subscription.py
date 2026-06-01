"""Subscription lifecycle.

MVP semantics:
- Payments are mocked. ``subscribe()`` writes a ``succeeded`` transaction
  for the first period and sets the subscription active immediately.
- ``cancel_at_period_end()`` sets the flag; access stays valid until the
  end of the current period.
- ``run_renewals()`` advances ``current_period_start/end`` for any active
  subscription past its period end (or flips it to ``expired`` if the
  customer asked to cancel).  Designed to be called by an admin button or
  a future cron — never by user input.
"""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from dateutil.relativedelta import relativedelta
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.subscription import (
    Subscription,
    SubscriptionPlan,
    SubscriptionTransaction,
)


class SubscriptionError(Exception):
    pass


class PlanNotFound(SubscriptionError):
    pass


class PlanInactive(SubscriptionError):
    pass


class AlreadySubscribed(SubscriptionError):
    pass


class SubscriptionNotFound(SubscriptionError):
    pass


def _advance(start: datetime, billing_period: str) -> datetime:
    """Return the next period_end given a billing cadence."""
    if billing_period == "monthly":
        return start + relativedelta(months=1)
    if billing_period == "quarterly":
        return start + relativedelta(months=3)
    if billing_period == "yearly":
        return start + relativedelta(years=1)
    # Fallback to monthly so we never crash on an unexpected value; the
    # CheckConstraint should prevent this in practice.
    return start + relativedelta(months=1)


# ---- plan CRUD ------------------------------------------------------------


async def create_plan(
    db: AsyncSession, *, vendor_id: UUID, payload
) -> SubscriptionPlan:
    plan = SubscriptionPlan(
        vendor_id=vendor_id,
        name=payload.name,
        description=payload.description,
        perks=payload.perks,
        billing_period=payload.billing_period,
        price_amount_cents=payload.price_amount_cents,
        price_currency=payload.price_currency.upper(),
        max_concurrent_visits=payload.max_concurrent_visits,
        is_active=payload.is_active,
    )
    db.add(plan)
    await db.flush()
    return plan


async def update_plan(
    db: AsyncSession, *, plan: SubscriptionPlan, payload
) -> SubscriptionPlan:
    for field, value in payload.model_dump(exclude_unset=True).items():
        if field == "price_currency" and value is not None:
            value = value.upper()
        setattr(plan, field, value)
    await db.flush()
    return plan


async def list_plans_for_vendor(
    db: AsyncSession, vendor_id: UUID, *, active_only: bool = False
) -> list[SubscriptionPlan]:
    stmt = select(SubscriptionPlan).where(
        SubscriptionPlan.vendor_id == vendor_id,
        SubscriptionPlan.deleted_at.is_(None),
    )
    if active_only:
        stmt = stmt.where(SubscriptionPlan.is_active.is_(True))
    stmt = stmt.order_by(
        SubscriptionPlan.is_active.desc(),
        SubscriptionPlan.price_amount_cents,
    )
    return list(await db.scalars(stmt))


async def get_plan(
    db: AsyncSession, *, plan_id: UUID
) -> SubscriptionPlan | None:
    return await db.scalar(
        select(SubscriptionPlan).where(
            SubscriptionPlan.id == plan_id,
            SubscriptionPlan.deleted_at.is_(None),
        )
    )


# ---- customer-facing actions ---------------------------------------------


async def subscribe(
    db: AsyncSession, *, customer_id: UUID, plan_id: UUID
) -> Subscription:
    plan = await get_plan(db, plan_id=plan_id)
    if plan is None:
        raise PlanNotFound("Plan not found")
    if not plan.is_active:
        raise PlanInactive("This plan is no longer available")

    # Block double-subscribing to the same vendor; switching plans should
    # cancel-then-resubscribe (small explicit step better than a silent
    # plan change).
    existing = await db.scalar(
        select(Subscription).where(
            Subscription.customer_id == customer_id,
            Subscription.vendor_id == plan.vendor_id,
            Subscription.status.in_(("trialing", "active", "past_due")),
            Subscription.deleted_at.is_(None),
        )
    )
    if existing is not None:
        raise AlreadySubscribed(
            "You already have an active subscription with this vendor"
        )

    now = datetime.now(UTC)
    sub = Subscription(
        customer_id=customer_id,
        vendor_id=plan.vendor_id,
        plan_id=plan.id,
        started_at=now,
        current_period_start=now,
        current_period_end=_advance(now, plan.billing_period),
        status="active",
        auto_renew=True,
        cancel_at_period_end=False,
    )
    db.add(sub)
    await db.flush()

    # Mock payment for the first period.
    db.add(
        SubscriptionTransaction(
            subscription_id=sub.id,
            amount_cents=plan.price_amount_cents,
            currency=plan.price_currency,
            status="succeeded",
            period_start=sub.current_period_start,
            period_end=sub.current_period_end,
        )
    )
    await db.flush()
    return sub


async def cancel_at_period_end(
    db: AsyncSession, *, subscription: Subscription
) -> Subscription:
    """Customer-initiated cancellation. Keeps access until period end."""
    subscription.cancel_at_period_end = True
    subscription.cancelled_at = datetime.now(UTC)
    subscription.auto_renew = False
    await db.flush()
    return subscription


async def list_my_subscriptions(
    db: AsyncSession, customer_id: UUID
) -> list[Subscription]:
    return list(
        await db.scalars(
            select(Subscription)
            .where(
                Subscription.customer_id == customer_id,
                Subscription.deleted_at.is_(None),
            )
            .order_by(Subscription.started_at.desc())
        )
    )


async def list_subscribers_for_vendor(
    db: AsyncSession, vendor_id: UUID
) -> list[Subscription]:
    return list(
        await db.scalars(
            select(Subscription)
            .where(
                Subscription.vendor_id == vendor_id,
                Subscription.deleted_at.is_(None),
            )
            .order_by(Subscription.current_period_end.desc())
        )
    )


# ---- renewal -------------------------------------------------------------


async def renew_subscription(
    db: AsyncSession, *, subscription: Subscription
) -> Subscription:
    """Idempotent renewal step. Called by admin button or a future cron.

    - If the customer asked to cancel: flip to expired.
    - Else: advance period, write a mock transaction, stay active.
    """
    now = datetime.now(UTC)
    # Only renew when we're past the period end (or right at it).
    period_end = subscription.current_period_end
    if period_end.tzinfo is None:
        period_end = period_end.replace(tzinfo=UTC)
    if period_end > now:
        return subscription  # nothing to do yet

    if subscription.cancel_at_period_end:
        subscription.status = "expired"
        await db.flush()
        return subscription

    plan = await get_plan(db, plan_id=subscription.plan_id)
    if plan is None or not plan.is_active:
        # Vendor pulled the plan — don't auto-renew on a dead plan.
        subscription.status = "expired"
        await db.flush()
        return subscription

    new_start = subscription.current_period_end
    new_end = _advance(new_start, plan.billing_period)
    subscription.current_period_start = new_start
    subscription.current_period_end = new_end
    subscription.status = "active"

    db.add(
        SubscriptionTransaction(
            subscription_id=subscription.id,
            amount_cents=plan.price_amount_cents,
            currency=plan.price_currency,
            status="succeeded",
            period_start=new_start,
            period_end=new_end,
        )
    )
    await db.flush()
    return subscription


async def run_renewals(db: AsyncSession) -> int:
    """Sweep every active subscription past its period end and renew/expire.

    Returns the number of subscriptions processed. Safe to call repeatedly.
    """
    now = datetime.now(UTC)
    rows = list(
        await db.scalars(
            select(Subscription).where(
                Subscription.status.in_(("active", "past_due")),
                Subscription.current_period_end <= now,
                Subscription.deleted_at.is_(None),
            )
        )
    )
    for sub in rows:
        await renew_subscription(db, subscription=sub)
    return len(rows)
