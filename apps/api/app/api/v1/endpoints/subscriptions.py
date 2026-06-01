"""Customer + admin subscription endpoints."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func, select

from app.api.deps import CurrentAdmin, CurrentUser, DbSession
from app.db.models.subscription import (
    Subscription,
    SubscriptionPlan,
    SubscriptionTransaction,
)
from app.db.models.vendor import Vendor
from app.schemas.subscription import (
    SubscribeIn,
    SubscriptionDetailOut,
    SubscriptionOut,
    SubscriptionPlanOut,
    SubscriptionTransactionOut,
)
from app.services import subscription as sub_svc

router = APIRouter()


# ---- Public: list active plans for a vendor (anonymous) ------------------


@router.get(
    "/vendors/{vendor_id}/plans", response_model=list[SubscriptionPlanOut]
)
async def list_vendor_plans(
    vendor_id: UUID, db: DbSession
) -> list[SubscriptionPlanOut]:
    # Only surface plans for approved vendors; otherwise customers could
    # see drafts.
    vendor = await db.scalar(
        select(Vendor).where(
            Vendor.id == vendor_id,
            Vendor.status == "approved",
            Vendor.deleted_at.is_(None),
        )
    )
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Vendor not found")
    plans = await sub_svc.list_plans_for_vendor(db, vendor_id, active_only=True)
    return [SubscriptionPlanOut.model_validate(p) for p in plans]


# ---- Customer-facing -----------------------------------------------------


@router.post(
    "/subscriptions",
    response_model=SubscriptionOut,
    status_code=status.HTTP_201_CREATED,
)
async def subscribe(
    payload: SubscribeIn, user: CurrentUser, db: DbSession
) -> SubscriptionOut:
    try:
        sub = await sub_svc.subscribe(db, customer_id=user.id, plan_id=payload.plan_id)
    except sub_svc.PlanNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    except sub_svc.PlanInactive as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    except sub_svc.AlreadySubscribed as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    await db.refresh(sub)
    return SubscriptionOut.model_validate(sub)


@router.get("/subscriptions/me", response_model=list[SubscriptionDetailOut])
async def list_my_subscriptions(
    user: CurrentUser, db: DbSession
) -> list[SubscriptionDetailOut]:
    subs = await sub_svc.list_my_subscriptions(db, user.id)
    if not subs:
        return []
    plan_ids = {s.plan_id for s in subs}
    vendor_ids = {s.vendor_id for s in subs}
    plans = {
        p.id: p
        for p in await db.scalars(
            select(SubscriptionPlan).where(SubscriptionPlan.id.in_(plan_ids))
        )
    }
    vendors = {
        v.id: v
        for v in await db.scalars(
            select(Vendor).where(Vendor.id.in_(vendor_ids))
        )
    }
    return [
        SubscriptionDetailOut(
            **SubscriptionOut.model_validate(s).model_dump(),
            plan=SubscriptionPlanOut.model_validate(plans[s.plan_id]),
            vendor_name=vendors[s.vendor_id].name,
            vendor_slug=vendors[s.vendor_id].slug,
        )
        for s in subs
        if s.plan_id in plans and s.vendor_id in vendors
    ]


@router.post(
    "/subscriptions/{subscription_id}/cancel", response_model=SubscriptionOut
)
async def cancel_my_subscription(
    subscription_id: UUID, user: CurrentUser, db: DbSession
) -> SubscriptionOut:
    sub = await db.scalar(
        select(Subscription).where(
            Subscription.id == subscription_id,
            Subscription.customer_id == user.id,
            Subscription.deleted_at.is_(None),
        )
    )
    if sub is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subscription not found")
    if sub.status in ("cancelled", "expired"):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Subscription already {sub.status}",
        )
    sub = await sub_svc.cancel_at_period_end(db, subscription=sub)
    await db.commit()
    return SubscriptionOut.model_validate(sub)


# ---- Merchant view: subscribers for my vendor ----------------------------


@router.get(
    "/vendors/me/subscriptions", response_model=list[SubscriptionOut]
)
async def list_my_subscribers(
    user: CurrentUser, db: DbSession
) -> list[SubscriptionOut]:
    from app.services import vendor as vendor_svc

    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    subs = await sub_svc.list_subscribers_for_vendor(db, vendor.id)
    return [SubscriptionOut.model_validate(s) for s in subs]


class SubscriptionStatsOut(BaseModel):
    """Aggregate subscription health for the merchant dashboard.

    MRR is normalized to a monthly figure regardless of plan cadence
    (quarterly = price/3, yearly = price/12). Currency-grouped so multi-
    region vendors aren't lied to with a single dollar number.
    """

    active_count: int
    new_in_30d: int
    cancelled_in_30d: int
    expired_count: int
    plans_active: int
    # currency -> monthly recurring revenue in cents
    mrr_cents_by_currency: dict[str, int]


@router.get(
    "/vendors/me/subscriptions/stats", response_model=SubscriptionStatsOut
)
async def subscription_stats(
    user: CurrentUser, db: DbSession
) -> SubscriptionStatsOut:
    from app.services import vendor as vendor_svc

    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")

    now = datetime.now(UTC)
    thirty_days_ago = now - timedelta(days=30)

    # Active = currently inside the period (covers both "active" and
    # "cancel at period end" — both still have access).
    active = list(
        await db.scalars(
            select(Subscription).where(
                Subscription.vendor_id == vendor.id,
                Subscription.deleted_at.is_(None),
                Subscription.status.in_(("active", "past_due", "trialing")),
                Subscription.current_period_end > now,
            )
        )
    )

    new_in_30d = (
        await db.execute(
            select(func.count(Subscription.id)).where(
                Subscription.vendor_id == vendor.id,
                Subscription.deleted_at.is_(None),
                Subscription.started_at >= thirty_days_ago,
            )
        )
    ).scalar_one()
    cancelled_in_30d = (
        await db.execute(
            select(func.count(Subscription.id)).where(
                Subscription.vendor_id == vendor.id,
                Subscription.deleted_at.is_(None),
                Subscription.cancelled_at.is_not(None),
                Subscription.cancelled_at >= thirty_days_ago,
            )
        )
    ).scalar_one()
    expired_count = (
        await db.execute(
            select(func.count(Subscription.id)).where(
                Subscription.vendor_id == vendor.id,
                Subscription.deleted_at.is_(None),
                Subscription.status == "expired",
            )
        )
    ).scalar_one()
    plans_active = (
        await db.execute(
            select(func.count(SubscriptionPlan.id)).where(
                SubscriptionPlan.vendor_id == vendor.id,
                SubscriptionPlan.is_active.is_(True),
                SubscriptionPlan.deleted_at.is_(None),
            )
        )
    ).scalar_one()

    # MRR rollup: load plans for the active subscriptions in one shot.
    plan_ids = {s.plan_id for s in active}
    plans = {
        p.id: p
        for p in await db.scalars(
            select(SubscriptionPlan).where(SubscriptionPlan.id.in_(plan_ids))
        )
    } if plan_ids else {}
    mrr_by_currency: dict[str, int] = {}
    for s in active:
        plan = plans.get(s.plan_id)
        if plan is None:
            continue
        cadence_divisor = {"monthly": 1, "quarterly": 3, "yearly": 12}.get(
            plan.billing_period, 1
        )
        monthly = plan.price_amount_cents // cadence_divisor
        mrr_by_currency[plan.price_currency] = (
            mrr_by_currency.get(plan.price_currency, 0) + monthly
        )

    return SubscriptionStatsOut(
        active_count=len(active),
        new_in_30d=int(new_in_30d),
        cancelled_in_30d=int(cancelled_in_30d),
        expired_count=int(expired_count),
        plans_active=int(plans_active),
        mrr_cents_by_currency=mrr_by_currency,
    )


# ---- Admin: manual renew (testing + recovery) ----------------------------


@router.post(
    "/admin/subscriptions/{subscription_id}/renew",
    response_model=SubscriptionOut,
)
async def admin_renew(
    subscription_id: UUID, admin: CurrentAdmin, db: DbSession
) -> SubscriptionOut:
    sub = await db.scalar(
        select(Subscription).where(
            Subscription.id == subscription_id,
            Subscription.deleted_at.is_(None),
        )
    )
    if sub is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subscription not found")
    sub = await sub_svc.renew_subscription(db, subscription=sub)
    await db.commit()
    return SubscriptionOut.model_validate(sub)


@router.post("/admin/subscriptions/run-renewals")
async def admin_run_renewals(
    admin: CurrentAdmin, db: DbSession
) -> dict[str, int]:
    n = await sub_svc.run_renewals(db)
    await db.commit()
    return {"processed": n}


# ---- Subscription transactions (history) ---------------------------------


@router.get(
    "/subscriptions/{subscription_id}/transactions",
    response_model=list[SubscriptionTransactionOut],
)
async def list_transactions(
    subscription_id: UUID, user: CurrentUser, db: DbSession
) -> list[SubscriptionTransactionOut]:
    sub = await db.scalar(
        select(Subscription).where(
            Subscription.id == subscription_id,
            Subscription.deleted_at.is_(None),
        )
    )
    if sub is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subscription not found")
    # Customer can see their own; admin can see any.
    if sub.customer_id != user.id and user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your subscription")
    rows = list(
        await db.scalars(
            select(SubscriptionTransaction)
            .where(SubscriptionTransaction.subscription_id == subscription_id)
            .order_by(SubscriptionTransaction.created_at.desc())
        )
    )
    return [SubscriptionTransactionOut.model_validate(r) for r in rows]
