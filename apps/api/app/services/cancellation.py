"""Cancellation fee policy + lifecycle.

Two flows:
- ``cancel_booking_by_customer`` and ``cancel_booking_by_vendor`` compute
  whether a late fee applies, mark the booking cancelled with the reason,
  and (for customer cancellations within the late window) accrue a
  ``CancellationFee`` row that will be auto-applied to the customer's next
  booking in the same currency.
- ``apply_pending_fees_to_booking`` runs from ``booking.create_booking``
  before the booking is persisted, summing pending fees and marking them
  ``applied``.

Vendor- and admin-initiated cancellations are always free for the customer.
"""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.booking import Booking
from app.db.models.cancellation_fee import CancellationFee
from app.services import settings as settings_svc


class CancellationError(Exception):
    pass


class BookingNotFound(CancellationError):
    pass


class BookingNotCancellable(CancellationError):
    pass


class NotAuthorized(CancellationError):
    pass


TERMINAL_STATUSES = {"cancelled", "completed", "no_show"}


def _hours_until(starts_at: datetime, now: datetime | None = None) -> float:
    now = now or datetime.now(UTC)
    if starts_at.tzinfo is None:
        starts_at = starts_at.replace(tzinfo=UTC)
    delta = starts_at - now
    return delta.total_seconds() / 3600


async def quote_cancellation(
    db: AsyncSession, booking: Booking
) -> tuple[bool, int, str, int]:
    """Return (will_charge_fee, fee_cents, fee_currency, free_hours).

    fee is in the booking's currency. If admin-configured fee currency
    differs from the booking currency, the customer is not charged on this
    booking — we don't do FX. Returns (False, 0, booking.currency, hours).
    """
    s = await settings_svc.get_settings(db)
    hours = _hours_until(booking.starts_at)
    if hours >= s.free_cancellation_hours:
        return False, 0, booking.currency, s.free_cancellation_hours
    if s.late_cancellation_fee_currency.upper() != (booking.currency or "").upper():
        return False, 0, booking.currency, s.free_cancellation_hours
    return True, s.late_cancellation_fee_cents, s.late_cancellation_fee_currency, s.free_cancellation_hours


async def cancel_booking_by_customer(
    db: AsyncSession,
    *,
    booking: Booking,
    customer_id: UUID,
    reason: str | None,
) -> tuple[Booking, CancellationFee | None]:
    if booking.customer_id != customer_id:
        raise NotAuthorized("Not your booking")
    if booking.status in TERMINAL_STATUSES:
        raise BookingNotCancellable(
            f"Cannot cancel a booking in status '{booking.status}'"
        )

    will_charge, fee_cents, fee_currency, _ = await quote_cancellation(db, booking)
    # Prepaid bookings (treatment course OR wellness program) don't carry a
    # late-fee — the session/credit is just restored to the wallet.
    is_package = (
        booking.treatment_package_id is not None
        or booking.wellness_program_credit_id is not None
    )

    booking.status = "cancelled"
    booking.cancelled_at = datetime.now(UTC)
    booking.cancelled_by = "customer"
    booking.cancellation_reason = reason

    fee: CancellationFee | None = None
    # Prepaid course bookings carry no money, so no late fee — instead the
    # session is returned to the customer's wallet.
    if not is_package and will_charge and fee_cents > 0:
        fee = CancellationFee(
            user_id=customer_id,
            source_booking_id=booking.id,
            amount_cents=fee_cents,
            currency=fee_currency.upper(),
            status="pending",
        )
        db.add(fee)
    if is_package and booking.treatment_package_id is not None:
        from app.services import treatment as treatment_svc

        await treatment_svc.restore_session(
            db, wallet_id=booking.treatment_package_id
        )
    if booking.wellness_program_credit_id is not None:
        from app.services import wellness_program as wp_svc

        await wp_svc.restore_credit(
            db, credit_id=booking.wellness_program_credit_id
        )
    await db.flush()
    return booking, fee


async def cancel_booking_by_vendor(
    db: AsyncSession,
    *,
    booking: Booking,
    reason: str | None,
    actor_role: str = "vendor",
) -> Booking:
    if booking.status in TERMINAL_STATUSES:
        raise BookingNotCancellable(
            f"Cannot cancel a booking in status '{booking.status}'"
        )
    booking.status = "cancelled"
    booking.cancelled_at = datetime.now(UTC)
    booking.cancelled_by = actor_role
    booking.cancellation_reason = reason
    if booking.treatment_package_id is not None:
        from app.services import treatment as treatment_svc

        await treatment_svc.restore_session(
            db, wallet_id=booking.treatment_package_id
        )
    if booking.wellness_program_credit_id is not None:
        from app.services import wellness_program as wp_svc

        await wp_svc.restore_credit(
            db, credit_id=booking.wellness_program_credit_id
        )
    await db.flush()
    return booking


async def apply_pending_fees_to_booking(
    db: AsyncSession,
    *,
    customer_id: UUID,
    currency: str,
) -> tuple[int, list[CancellationFee]]:
    """Find pending fees for this customer + currency and return (total, rows).

    Caller is responsible for adding ``total`` to the booking total and,
    after the booking is persisted, calling ``mark_fees_applied(fees, booking_id)``.
    Kept in two phases because the booking ID doesn't exist until flush.
    """
    rows = list(
        await db.scalars(
            select(CancellationFee).where(
                CancellationFee.user_id == customer_id,
                CancellationFee.status == "pending",
                CancellationFee.currency == currency.upper(),
                CancellationFee.deleted_at.is_(None),
            )
        )
    )
    total = sum(r.amount_cents for r in rows)
    return total, rows


def mark_fees_applied(fees: list[CancellationFee], booking_id: UUID) -> None:
    now = datetime.now(UTC)
    for f in fees:
        f.status = "applied"
        f.applied_to_booking_id = booking_id
        f.applied_at = now


async def list_pending_fees_for_user(
    db: AsyncSession, user_id: UUID
) -> list[CancellationFee]:
    return list(
        await db.scalars(
            select(CancellationFee).where(
                CancellationFee.user_id == user_id,
                CancellationFee.status == "pending",
                CancellationFee.deleted_at.is_(None),
            )
        )
    )


async def list_all_fees(
    db: AsyncSession, status_filter: str | None = None
) -> list[CancellationFee]:
    stmt = select(CancellationFee).where(CancellationFee.deleted_at.is_(None))
    if status_filter:
        stmt = stmt.where(CancellationFee.status == status_filter)
    stmt = stmt.order_by(CancellationFee.created_at.desc())
    return list(await db.scalars(stmt))


async def waive_fee(
    db: AsyncSession,
    *,
    fee_id: UUID,
    admin_id: UUID,
    reason: str,
) -> CancellationFee:
    fee = await db.scalar(
        select(CancellationFee).where(
            CancellationFee.id == fee_id, CancellationFee.deleted_at.is_(None)
        )
    )
    if fee is None:
        raise BookingNotFound("Fee not found")
    if fee.status != "pending":
        raise BookingNotCancellable(f"Fee is already {fee.status}")
    fee.status = "waived"
    fee.waived_by = admin_id
    fee.waived_at = datetime.now(UTC)
    fee.waived_reason = reason
    await db.flush()
    return fee
