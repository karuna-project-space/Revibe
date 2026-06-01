"""Merchant-side subscription-plan CRUD."""

from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.subscription import SubscriptionPlan
from app.schemas.subscription import (
    SubscriptionPlanIn,
    SubscriptionPlanOut,
    SubscriptionPlanUpdateIn,
)
from app.services import subscription as sub_svc
from app.services import vendor as vendor_svc

router = APIRouter()


@router.get("/me/plans", response_model=list[SubscriptionPlanOut])
async def list_my_plans(
    user: CurrentUser, db: DbSession
) -> list[SubscriptionPlanOut]:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    plans = await sub_svc.list_plans_for_vendor(db, vendor.id)
    return [SubscriptionPlanOut.model_validate(p) for p in plans]


@router.post(
    "/me/plans",
    response_model=SubscriptionPlanOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_plan(
    payload: SubscriptionPlanIn, user: CurrentUser, db: DbSession
) -> SubscriptionPlanOut:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    plan = await sub_svc.create_plan(db, vendor_id=vendor.id, payload=payload)
    await db.commit()
    await db.refresh(plan)
    return SubscriptionPlanOut.model_validate(plan)


@router.patch("/me/plans/{plan_id}", response_model=SubscriptionPlanOut)
async def update_plan(
    plan_id: UUID,
    payload: SubscriptionPlanUpdateIn,
    user: CurrentUser,
    db: DbSession,
) -> SubscriptionPlanOut:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    plan = await db.scalar(
        select(SubscriptionPlan).where(
            SubscriptionPlan.id == plan_id,
            SubscriptionPlan.vendor_id == vendor.id,
            SubscriptionPlan.deleted_at.is_(None),
        )
    )
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Plan not found")
    plan = await sub_svc.update_plan(db, plan=plan, payload=payload)
    await db.commit()
    return SubscriptionPlanOut.model_validate(plan)
