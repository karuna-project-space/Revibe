from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.gift_card import GiftCard
from app.db.models.vendor import Vendor
from app.schemas.gift_card import (
    GiftCardBalance,
    GiftCardOut,
    GiftCardPurchaseIn,
    OfferingOut,
    OfferingUpsertIn,
)
from app.services import gift_card as gc_svc

router = APIRouter()


async def _get_owner_vendor(db, user_id: UUID) -> Vendor | None:
    return await db.scalar(
        select(Vendor).where(Vendor.owner_user_id == user_id, Vendor.deleted_at.is_(None))
    )


def _to_out(card: GiftCard) -> GiftCardOut:
    return GiftCardOut(
        id=card.id,
        vendor_id=card.vendor_id,
        code=card.code,
        purchaser_user_id=card.purchaser_user_id,
        recipient_name=card.recipient_name,
        recipient_email=card.recipient_email,
        message=card.message,
        initial_amount_cents=card.initial_amount_cents,
        current_balance_cents=card.current_balance_cents,
        currency=card.currency,
        expires_at=card.expires_at,
        purchased_at=card.purchased_at,
        status=gc_svc.status(card),
    )


# ---- Merchant: offering config ------------------------------------------------

@router.put("/vendors/me/gift-card-offering", response_model=OfferingOut)
async def upsert_my_offering(
    payload: OfferingUpsertIn, user: CurrentUser, db: DbSession
) -> OfferingOut:
    vendor = await _get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    offering = await gc_svc.upsert_offering(db, vendor_id=vendor.id, data=payload)
    await db.commit()
    await db.refresh(offering)
    return OfferingOut.model_validate(offering)


@router.get("/vendors/me/gift-card-offering", response_model=OfferingOut | None)
async def get_my_offering(user: CurrentUser, db: DbSession) -> OfferingOut | None:
    vendor = await _get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    offering = await gc_svc.get_offering(db, vendor.id)
    return OfferingOut.model_validate(offering) if offering else None


# ---- Public: discovery --------------------------------------------------------

@router.get(
    "/vendors/{vendor_id}/gift-card-offering", response_model=OfferingOut | None
)
async def get_vendor_offering(vendor_id: UUID, db: DbSession) -> OfferingOut | None:
    vendor = await db.scalar(
        select(Vendor).where(
            Vendor.id == vendor_id,
            Vendor.status == "approved",
            Vendor.deleted_at.is_(None),
        )
    )
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Vendor not found")
    offering = await gc_svc.get_offering(db, vendor_id)
    if offering is None or not offering.is_active:
        return None
    return OfferingOut.model_validate(offering)


# ---- Customer: purchase, list, balance ----------------------------------------

@router.post(
    "/gift-cards", response_model=GiftCardOut, status_code=status.HTTP_201_CREATED
)
async def purchase_gift_card(
    payload: GiftCardPurchaseIn, user: CurrentUser, db: DbSession
) -> GiftCardOut:
    try:
        card = await gc_svc.purchase(db, purchaser_user_id=user.id, data=payload)
    except gc_svc.OfferingNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    except gc_svc.AmountNotAllowed as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    except gc_svc.GiftCardError as e:
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, str(e)) from None
    await db.commit()
    await db.refresh(card)
    return _to_out(card)


@router.get("/gift-cards/me", response_model=list[GiftCardOut])
async def list_my_gift_cards(user: CurrentUser, db: DbSession) -> list[GiftCardOut]:
    cards = await gc_svc.list_for_purchaser(db, user_id=user.id)
    return [_to_out(c) for c in cards]


@router.get("/gift-cards/balance/{code}", response_model=GiftCardBalance)
async def get_gift_card_balance(
    code: str, user: CurrentUser, db: DbSession
) -> GiftCardBalance:
    try:
        card = await gc_svc.lookup_by_code(db, code=code)
    except gc_svc.GiftCardNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    return GiftCardBalance(
        vendor_id=card.vendor_id,
        current_balance_cents=card.current_balance_cents,
        currency=card.currency,
        expires_at=card.expires_at,
        status=gc_svc.status(card),
    )
