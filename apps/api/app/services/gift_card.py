"""Gift card offering, purchase, balance lookup, and redemption.

Important: this slice does NOT integrate a real payment processor. ``purchase``
records the gift card as if payment succeeded. In production this would be
gated by a successful Stripe/Razorpay PaymentIntent — see PRD §5.
"""
from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.gift_card import (
    GiftCard,
    GiftCardOffering,
    GiftCardRedemption,
)
from app.db.models.vendor import Vendor
from app.schemas.gift_card import GiftCardPurchaseIn, OfferingUpsertIn

# Avoid 0/O and 1/I to keep handwritten redemption mistakes rare.
_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_CODE_LENGTH = 12  # 32^12 ≈ 1.15e18, plenty of headroom


class GiftCardError(Exception):
    """Base class for gift card flow errors."""


class OfferingNotFound(GiftCardError):
    pass


class AmountNotAllowed(GiftCardError):
    pass


class GiftCardNotFound(GiftCardError):
    pass


class GiftCardExpired(GiftCardError):
    pass


class GiftCardEmpty(GiftCardError):
    pass


class WrongVendor(GiftCardError):
    pass


# ---- Code generation ----------------------------------------------------------


def _gen_code() -> str:
    body = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(_CODE_LENGTH))
    # Format as XXXX-XXXX-XXXX for legibility
    return f"{body[0:4]}-{body[4:8]}-{body[8:12]}"


def _normalize_code(code: str) -> str:
    return code.strip().upper()


# ---- Offering (merchant) ------------------------------------------------------


async def get_offering(db: AsyncSession, vendor_id: UUID) -> GiftCardOffering | None:
    return await db.scalar(
        select(GiftCardOffering).where(
            GiftCardOffering.vendor_id == vendor_id,
            GiftCardOffering.deleted_at.is_(None),
        )
    )


async def upsert_offering(
    db: AsyncSession, *, vendor_id: UUID, data: OfferingUpsertIn
) -> GiftCardOffering:
    existing = await get_offering(db, vendor_id)
    if existing is None:
        offering = GiftCardOffering(
            vendor_id=vendor_id,
            is_active=data.is_active,
            denominations_cents=data.denominations_cents,
            allow_custom_amount=data.allow_custom_amount,
            min_amount_cents=data.min_amount_cents,
            max_amount_cents=data.max_amount_cents,
            validity_days=data.validity_days,
            currency=data.currency,
        )
        db.add(offering)
        await db.flush()
        return offering
    for field, value in data.model_dump().items():
        setattr(existing, field, value)
    await db.flush()
    return existing


# ---- Purchase (customer) ------------------------------------------------------


def _amount_allowed(offering: GiftCardOffering, amount_cents: int) -> bool:
    if amount_cents in offering.denominations_cents:
        return True
    if not offering.allow_custom_amount:
        return False
    if (
        offering.min_amount_cents is not None
        and amount_cents < offering.min_amount_cents
    ):
        return False
    if (
        offering.max_amount_cents is not None
        and amount_cents > offering.max_amount_cents
    ):
        return False
    return True


async def purchase(
    db: AsyncSession,
    *,
    purchaser_user_id: UUID,
    data: GiftCardPurchaseIn,
) -> GiftCard:
    vendor = await db.scalar(
        select(Vendor).where(
            Vendor.id == data.vendor_id,
            Vendor.status == "approved",
            Vendor.deleted_at.is_(None),
        )
    )
    if vendor is None:
        raise OfferingNotFound("Vendor not found")

    offering = await get_offering(db, data.vendor_id)
    if offering is None or not offering.is_active:
        raise OfferingNotFound("This vendor doesn't offer gift cards")

    if not _amount_allowed(offering, data.amount_cents):
        raise AmountNotAllowed(
            "Amount must match an offered denomination or fall within the allowed range"
        )

    now = datetime.now(UTC)
    expires_at = now + timedelta(days=offering.validity_days)

    # Try a few codes — collisions are astronomically rare but make sure we
    # never silently insert a duplicate.
    for _ in range(5):
        code = _gen_code()
        existing = await db.scalar(select(GiftCard.id).where(GiftCard.code == code))
        if existing is None:
            break
    else:
        raise GiftCardError("Could not generate a unique code; try again")

    card = GiftCard(
        vendor_id=data.vendor_id,
        code=code,
        purchaser_user_id=purchaser_user_id,
        recipient_name=data.recipient_name,
        recipient_email=data.recipient_email,
        message=data.message,
        initial_amount_cents=data.amount_cents,
        current_balance_cents=data.amount_cents,
        currency=offering.currency,
        expires_at=expires_at,
        purchased_at=now,
    )
    db.add(card)
    await db.flush()
    return card


def status(card: GiftCard, *, now: datetime | None = None) -> Literal["active", "redeemed", "expired"]:
    now = now or datetime.now(UTC)
    if card.current_balance_cents <= 0:
        return "redeemed"
    if card.expires_at <= now:
        return "expired"
    return "active"


# ---- Balance lookup (logged-in customer) --------------------------------------


async def lookup_by_code(db: AsyncSession, *, code: str) -> GiftCard:
    card = await db.scalar(
        select(GiftCard).where(
            GiftCard.code == _normalize_code(code),
            GiftCard.deleted_at.is_(None),
        )
    )
    if card is None:
        raise GiftCardNotFound("No gift card with that code")
    return card


# ---- Listing for owner --------------------------------------------------------


async def list_for_purchaser(
    db: AsyncSession, *, user_id: UUID
) -> list[GiftCard]:
    rows = await db.scalars(
        select(GiftCard)
        .where(
            GiftCard.purchaser_user_id == user_id,
            GiftCard.deleted_at.is_(None),
        )
        .order_by(GiftCard.purchased_at.desc())
    )
    return list(rows)


# ---- Resolution at booking time -----------------------------------------------


@dataclass
class ResolvedGiftCard:
    gift_card: GiftCard
    amount_to_apply_cents: int


async def resolve_for_booking(
    db: AsyncSession,
    *,
    vendor_id: UUID,
    amount_due_cents: int,
    gift_card_code: str | None,
) -> ResolvedGiftCard | None:
    """Validate and pre-compute the gift card draw, but do NOT mutate state.
    The actual deduction happens in :func:`record_redemption`."""
    if not gift_card_code or amount_due_cents <= 0:
        return None

    card = await lookup_by_code(db, code=gift_card_code)
    if card.vendor_id != vendor_id:
        raise WrongVendor("Gift card is for a different vendor")
    s = status(card)
    if s == "expired":
        raise GiftCardExpired("Gift card has expired")
    if s == "redeemed":
        raise GiftCardEmpty("Gift card has no remaining balance")
    apply_cents = min(card.current_balance_cents, amount_due_cents)
    return ResolvedGiftCard(gift_card=card, amount_to_apply_cents=apply_cents)


async def record_redemption(
    db: AsyncSession,
    *,
    gift_card: GiftCard,
    booking_id: UUID,
    amount_cents: int,
) -> GiftCardRedemption:
    if amount_cents <= 0:
        raise GiftCardError("Redemption amount must be positive")
    if amount_cents > gift_card.current_balance_cents:
        # Defensive — resolve_for_booking should already have clamped this.
        raise GiftCardEmpty("Insufficient gift card balance")
    gift_card.current_balance_cents -= amount_cents
    redemption = GiftCardRedemption(
        gift_card_id=gift_card.id,
        booking_id=booking_id,
        amount_cents=amount_cents,
    )
    db.add(redemption)
    await db.flush()
    return redemption
