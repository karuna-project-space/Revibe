"""Promotion lifecycle, resolution, and redemption.

Resolution rules:
  • If the customer passes a ``promo_code``, look it up on the vendor; validate
    eligibility; apply.
  • If no code is passed, find the best **auto-applicable** (codeless) active
    promo that matches the vendor and service. Best == largest discount on this
    specific subtotal.

We never stack: at most one promotion per booking.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.promotion import Promotion, PromotionRedemption
from app.schemas.promotion import PromotionCreateIn, PromotionUpdateIn


class PromotionError(Exception):
    """Base for promotion domain errors."""


class PromoNotFound(PromotionError):
    pass


class PromoExpired(PromotionError):
    pass


class PromoNotStarted(PromotionError):
    pass


class PromoPaused(PromotionError):
    pass


class PromoCapReached(PromotionError):
    pass


class PromoNotEligible(PromotionError):
    """Promo exists but doesn't apply (wrong vendor/service)."""


@dataclass
class ResolvedPromotion:
    promotion: Promotion
    discount_amount_cents: int


# ---- Lifecycle ------------------------------------------------------------------


async def create_promotion(
    db: AsyncSession, *, vendor_id: UUID, data: PromotionCreateIn
) -> Promotion:
    promo = Promotion(
        vendor_id=vendor_id,
        code=data.code,
        title=data.title,
        description=data.description,
        discount_type=data.discount_type,
        discount_value=data.discount_value,
        currency=data.currency.upper(),
        service_id=data.service_id,
        starts_at=data.starts_at,
        ends_at=data.ends_at,
        max_redemptions=data.max_redemptions,
        max_per_user=data.max_per_user,
        status="active",
    )
    db.add(promo)
    await db.flush()
    return promo


async def update_promotion(
    db: AsyncSession, *, promo: Promotion, data: PromotionUpdateIn
) -> Promotion:
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(promo, field, value)
    if promo.starts_at >= promo.ends_at:
        raise PromotionError("ends_at must be after starts_at")
    await db.flush()
    return promo


async def list_for_vendor_all(
    db: AsyncSession, *, vendor_id: UUID
) -> list[Promotion]:
    rows = await db.scalars(
        select(Promotion)
        .where(Promotion.vendor_id == vendor_id, Promotion.deleted_at.is_(None))
        .order_by(Promotion.created_at.desc())
    )
    return list(rows)


async def list_active_for_vendor_public(
    db: AsyncSession, *, vendor_id: UUID, now: datetime | None = None
) -> list[Promotion]:
    now = now or datetime.now(UTC)
    rows = await db.scalars(
        select(Promotion)
        .where(
            Promotion.vendor_id == vendor_id,
            Promotion.deleted_at.is_(None),
            Promotion.status == "active",
            Promotion.starts_at <= now,
            Promotion.ends_at > now,
        )
        .order_by(Promotion.ends_at)
    )
    return list(rows)


async def promotion_stats(
    db: AsyncSession, *, promotion_id: UUID
) -> tuple[int, int]:
    row = (
        await db.execute(
            select(
                func.count(PromotionRedemption.id),
                func.coalesce(func.sum(PromotionRedemption.amount_discounted_cents), 0),
            ).where(
                PromotionRedemption.promotion_id == promotion_id,
                PromotionRedemption.deleted_at.is_(None),
            )
        )
    ).one()
    return int(row[0] or 0), int(row[1] or 0)


# ---- Resolution + redemption ---------------------------------------------------


def _compute_discount(promo: Promotion, subtotal_cents: int) -> int:
    if promo.discount_type == "percent":
        cents = int(subtotal_cents * (float(promo.discount_value) / 100.0))
    else:  # fixed (value is in cents)
        cents = int(promo.discount_value)
    return min(max(cents, 0), subtotal_cents)


async def _redemption_counts(
    db: AsyncSession, *, promotion_id: UUID, customer_id: UUID
) -> tuple[int, int]:
    total = await db.scalar(
        select(func.count(PromotionRedemption.id)).where(
            PromotionRedemption.promotion_id == promotion_id,
            PromotionRedemption.deleted_at.is_(None),
        )
    )
    by_user = await db.scalar(
        select(func.count(PromotionRedemption.id)).where(
            PromotionRedemption.promotion_id == promotion_id,
            PromotionRedemption.customer_id == customer_id,
            PromotionRedemption.deleted_at.is_(None),
        )
    )
    return int(total or 0), int(by_user or 0)


async def _check_eligibility(
    db: AsyncSession,
    promo: Promotion,
    *,
    vendor_id: UUID,
    service_id: UUID,
    customer_id: UUID,
    now: datetime,
) -> None:
    if promo.vendor_id != vendor_id:
        raise PromoNotEligible("Promo is for a different vendor")
    if promo.service_id is not None and promo.service_id != service_id:
        raise PromoNotEligible("Promo doesn't apply to this service")
    if promo.deleted_at is not None or promo.status != "active":
        raise PromoPaused("Promo is not active")
    if promo.starts_at > now:
        raise PromoNotStarted("Promo hasn't started yet")
    if promo.ends_at <= now:
        raise PromoExpired("Promo has expired")

    total, by_user = await _redemption_counts(
        db, promotion_id=promo.id, customer_id=customer_id
    )
    if promo.max_redemptions is not None and total >= promo.max_redemptions:
        raise PromoCapReached("This offer has been fully claimed")
    if by_user >= promo.max_per_user:
        raise PromoCapReached("You've already used this offer the maximum number of times")


async def resolve_for_booking(
    db: AsyncSession,
    *,
    vendor_id: UUID,
    service_id: UUID,
    customer_id: UUID,
    subtotal_cents: int,
    promo_code: str | None,
    now: datetime | None = None,
) -> ResolvedPromotion | None:
    """Return the best promotion to apply, or None if none applies.

    When ``promo_code`` is provided, the caller is opting into that specific
    promotion; if it doesn't validate we **raise** so the booking surfaces a
    clear error. When ``promo_code`` is None we silently pick the best
    auto-applicable codeless promo, or return None.
    """
    now = now or datetime.now(UTC)

    if promo_code:
        promo = await db.scalar(
            select(Promotion).where(
                Promotion.vendor_id == vendor_id,
                Promotion.code == promo_code.strip().upper(),
                Promotion.deleted_at.is_(None),
            )
        )
        if promo is None:
            raise PromoNotFound("Unknown promo code")
        await _check_eligibility(
            db,
            promo,
            vendor_id=vendor_id,
            service_id=service_id,
            customer_id=customer_id,
            now=now,
        )
        return ResolvedPromotion(
            promotion=promo,
            discount_amount_cents=_compute_discount(promo, subtotal_cents),
        )

    # Auto-apply: codeless, eligible, best discount
    candidates = list(
        await db.scalars(
            select(Promotion).where(
                Promotion.vendor_id == vendor_id,
                Promotion.code.is_(None),
                Promotion.deleted_at.is_(None),
                Promotion.status == "active",
                Promotion.starts_at <= now,
                Promotion.ends_at > now,
            )
        )
    )
    best: ResolvedPromotion | None = None
    for promo in candidates:
        try:
            await _check_eligibility(
                db,
                promo,
                vendor_id=vendor_id,
                service_id=service_id,
                customer_id=customer_id,
                now=now,
            )
        except PromotionError:
            continue
        amount = _compute_discount(promo, subtotal_cents)
        if amount <= 0:
            continue
        if best is None or amount > best.discount_amount_cents:
            best = ResolvedPromotion(promotion=promo, discount_amount_cents=amount)
    return best


async def record_redemption(
    db: AsyncSession,
    *,
    promotion: Promotion,
    customer_id: UUID,
    booking_id: UUID,
    amount_discounted_cents: int,
) -> PromotionRedemption:
    redemption = PromotionRedemption(
        promotion_id=promotion.id,
        customer_id=customer_id,
        booking_id=booking_id,
        amount_discounted_cents=amount_discounted_cents,
    )
    db.add(redemption)
    await db.flush()
    return redemption
