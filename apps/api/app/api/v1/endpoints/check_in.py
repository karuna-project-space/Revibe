"""Gym / fitness check-in endpoints.

Route order matters: literal `/vendors/me/...` routes are registered before
the `/vendors/{vendor_id}/...` public ones so FastAPI matches `me` rather
than treating it as a UUID.
"""

from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.check_in import GymCheckIn
from app.db.models.user import User
from app.db.models.vendor import Vendor
from app.schemas.check_in import (
    CheckInOut,
    CheckInStatsOut,
    MemberOut,
    MerchantLogCheckInIn,
)
from app.services import check_in as check_in_svc
from app.services import vendor as vendor_svc

router = APIRouter()


async def _my_vendor(db, user_id: UUID) -> Vendor:
    v = await vendor_svc.get_owner_vendor(db, user_id)
    if v is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "No vendor profile for this user"
        )
    return v


async def _approved_vendor_or_404(db, vendor_id: UUID) -> Vendor:
    v = await db.scalar(
        select(Vendor).where(
            Vendor.id == vendor_id,
            Vendor.status == "approved",
            Vendor.deleted_at.is_(None),
        )
    )
    if v is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Vendor not found")
    return v


def _enrich(rows: list[GymCheckIn], users: dict[UUID, User]) -> list[CheckInOut]:
    out: list[CheckInOut] = []
    for ci in rows:
        u = users.get(ci.customer_id)
        out.append(
            CheckInOut(
                id=ci.id,
                customer_id=ci.customer_id,
                vendor_id=ci.vendor_id,
                location_id=ci.location_id,
                subscription_id=ci.subscription_id,
                checked_in_at=ci.checked_in_at,
                checked_out_at=ci.checked_out_at,
                source=ci.source,
                customer_name=u.full_name if u else None,
                customer_phone=u.phone if u else None,
            )
        )
    return out


# ============================================================
# Merchant: log a check-in, browse log, member roster, stats
# ============================================================


@router.post(
    "/vendors/me/check-ins",
    response_model=CheckInOut,
    status_code=status.HTTP_201_CREATED,
)
async def merchant_log_check_in(
    payload: MerchantLogCheckInIn, user: CurrentUser, db: DbSession
) -> CheckInOut:
    v = await _my_vendor(db, user.id)
    try:
        ci = await check_in_svc.record_check_in(
            db,
            customer_id=payload.customer_id,
            vendor_id=v.id,
            source="merchant",
            location_id=payload.location_id,
        )
    except check_in_svc.NoActiveMembership as e:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, str(e)) from None
    except check_in_svc.AlreadyCheckedInRecently as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    u = await db.scalar(select(User).where(User.id == ci.customer_id))
    return _enrich([ci], {u.id: u} if u else {})[0]


@router.get("/vendors/me/check-ins", response_model=list[CheckInOut])
async def merchant_list_check_ins(
    user: CurrentUser, db: DbSession, limit: int = 100
) -> list[CheckInOut]:
    v = await _my_vendor(db, user.id)
    rows = await check_in_svc.list_for_vendor(db, v.id, limit=limit)
    customer_ids = {r.customer_id for r in rows}
    users = (
        {
            u.id: u
            for u in await db.scalars(
                select(User).where(User.id.in_(customer_ids))
            )
        }
        if customer_ids
        else {}
    )
    return _enrich(rows, users)


@router.get(
    "/vendors/me/check-ins/stats", response_model=CheckInStatsOut
)
async def merchant_check_in_stats(
    user: CurrentUser, db: DbSession, days: int = 7
) -> CheckInStatsOut:
    v = await _my_vendor(db, user.id)
    return CheckInStatsOut(**await check_in_svc.stats_for_vendor(db, v.id, days=days))


@router.get("/vendors/me/members", response_model=list[MemberOut])
async def merchant_list_members(
    user: CurrentUser, db: DbSession
) -> list[MemberOut]:
    v = await _my_vendor(db, user.id)
    rows = await check_in_svc.members_for_vendor(db, v.id)
    out: list[MemberOut] = []
    for r in rows:
        sub = r["subscription"]
        out.append(
            MemberOut(
                subscription_id=sub.id,
                customer_id=sub.customer_id,
                customer_name=r["customer_name"],
                customer_phone=r["customer_phone"],
                plan_id=sub.plan_id,
                plan_name=r["plan_name"],
                plan_price_cents=r["plan_price_cents"],
                plan_currency=r["plan_currency"],
                status=sub.status,
                started_at=sub.started_at,
                current_period_end=sub.current_period_end,
                cancel_at_period_end=sub.cancel_at_period_end,
                last_check_in_at=r["last_check_in_at"],
                visit_count=r["visit_count"],
            )
        )
    return out


# ============================================================
# Customer: self check-in + my history
# ============================================================


@router.get("/check-ins/me", response_model=list[CheckInOut])
async def my_check_ins(
    user: CurrentUser, db: DbSession, limit: int = 50
) -> list[CheckInOut]:
    rows = await check_in_svc.list_for_customer(db, user.id, limit=limit)
    out = _enrich(rows, {user.id: user})
    if not rows:
        return out
    vendor_names = {
        vid: name
        for vid, name in (
            await db.execute(
                select(Vendor.id, Vendor.name).where(
                    Vendor.id.in_({r.vendor_id for r in rows})
                )
            )
        ).all()
    }
    for o, r in zip(out, rows):
        o.vendor_name = vendor_names.get(r.vendor_id)
    return out


@router.post(
    "/vendors/{vendor_id}/check-in",
    response_model=CheckInOut,
    status_code=status.HTTP_201_CREATED,
)
async def self_check_in(
    vendor_id: UUID, user: CurrentUser, db: DbSession
) -> CheckInOut:
    await _approved_vendor_or_404(db, vendor_id)
    try:
        ci = await check_in_svc.record_check_in(
            db, customer_id=user.id, vendor_id=vendor_id, source="self"
        )
    except check_in_svc.NoActiveMembership as e:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, str(e)) from None
    except check_in_svc.AlreadyCheckedInRecently as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    return _enrich([ci], {user.id: user})[0]
