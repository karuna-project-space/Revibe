from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.promotion import Promotion
from app.db.models.vendor import Vendor
from app.schemas.promotion import (
    PromotionCreateIn,
    PromotionOut,
    PromotionPreview,
    PromotionStats,
    PromotionUpdateIn,
    to_preview,
)
from app.services import promotion as promo_svc

router = APIRouter()


async def _get_owner_vendor(db, user_id: UUID) -> Vendor | None:
    return await db.scalar(
        select(Vendor).where(Vendor.owner_user_id == user_id, Vendor.deleted_at.is_(None))
    )


# ---- Merchant endpoints --------------------------------------------------------

@router.post(
    "/vendors/me/promotions",
    response_model=PromotionOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_my_promotion(
    payload: PromotionCreateIn, user: CurrentUser, db: DbSession
) -> PromotionOut:
    vendor = await _get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    try:
        promo = await promo_svc.create_promotion(db, vendor_id=vendor.id, data=payload)
    except promo_svc.PromotionError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    await db.commit()
    await db.refresh(promo)
    return PromotionOut.model_validate(promo)


@router.get("/vendors/me/promotions", response_model=list[PromotionOut])
async def list_my_promotions(
    user: CurrentUser,
    db: DbSession,
    currency: Annotated[str | None, Query(min_length=3, max_length=3)] = None,
) -> list[PromotionOut]:
    vendor = await _get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    rows = await promo_svc.list_for_vendor_all(db, vendor_id=vendor.id)
    if currency:
        rows = [r for r in rows if (r.currency or "").upper() == currency.upper()]
    return [PromotionOut.model_validate(r) for r in rows]


@router.patch("/vendors/me/promotions/{promotion_id}", response_model=PromotionOut)
async def update_my_promotion(
    promotion_id: UUID,
    payload: PromotionUpdateIn,
    user: CurrentUser,
    db: DbSession,
) -> PromotionOut:
    vendor = await _get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    promo = await db.scalar(
        select(Promotion).where(
            Promotion.id == promotion_id,
            Promotion.vendor_id == vendor.id,
            Promotion.deleted_at.is_(None),
        )
    )
    if promo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Promotion not found")
    try:
        await promo_svc.update_promotion(db, promo=promo, data=payload)
    except promo_svc.PromotionError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    await db.commit()
    await db.refresh(promo)
    return PromotionOut.model_validate(promo)


@router.get(
    "/vendors/me/promotions/{promotion_id}/stats", response_model=PromotionStats
)
async def my_promotion_stats(
    promotion_id: UUID, user: CurrentUser, db: DbSession
) -> PromotionStats:
    vendor = await _get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    promo = await db.scalar(
        select(Promotion).where(
            Promotion.id == promotion_id,
            Promotion.vendor_id == vendor.id,
            Promotion.deleted_at.is_(None),
        )
    )
    if promo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Promotion not found")
    count, total = await promo_svc.promotion_stats(db, promotion_id=promo.id)
    return PromotionStats(
        promotion_id=promo.id,
        redemptions=count,
        discount_amount_cents=total,
    )


# ---- Public endpoint -----------------------------------------------------------

@router.get(
    "/vendors/{vendor_id}/promotions", response_model=list[PromotionPreview]
)
async def list_vendor_promotions(vendor_id: UUID, db: DbSession) -> list[PromotionPreview]:
    vendor = await db.scalar(
        select(Vendor).where(
            Vendor.id == vendor_id, Vendor.status == "approved", Vendor.deleted_at.is_(None)
        )
    )
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Vendor not found")
    rows = await promo_svc.list_active_for_vendor_public(db, vendor_id=vendor_id)
    return [to_preview(p) for p in rows]
