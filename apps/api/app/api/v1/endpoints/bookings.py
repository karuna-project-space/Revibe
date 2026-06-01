from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.booking import Booking
from app.schemas.booking import (
    BookingCreateIn,
    BookingOut,
    BookingRescheduleIn,
    RescheduleQuote,
)
from app.schemas.cancellation import CancelBookingIn, CancellationQuote
from app.services import booking as booking_svc
from app.services import cancellation as cancel_svc
from app.services import gift_card as gc_svc
from app.services import promotion as promo_svc

router = APIRouter()


@router.get("/me", response_model=list[BookingOut])
async def list_my_bookings(user: CurrentUser, db: DbSession) -> list[BookingOut]:
    items = await db.scalars(
        select(Booking)
        .where(Booking.customer_id == user.id, Booking.deleted_at.is_(None))
        .order_by(Booking.starts_at.desc())
    )
    return [BookingOut.model_validate(b) for b in items]


@router.get("/me/pending-fees", response_model=list[dict])
async def list_my_pending_fees(user: CurrentUser, db: DbSession) -> list[dict]:
    """Pending late-cancellation fees that will be added to this user's next booking."""
    fees = await cancel_svc.list_pending_fees_for_user(db, user.id)
    return [
        {
            "id": str(f.id),
            "amount_cents": f.amount_cents,
            "currency": f.currency,
            "source_booking_id": str(f.source_booking_id) if f.source_booking_id else None,
            "created_at": f.created_at.isoformat(),
        }
        for f in fees
    ]


@router.post("/", response_model=BookingOut, status_code=status.HTTP_201_CREATED)
async def create_my_booking(
    payload: BookingCreateIn, user: CurrentUser, db: DbSession
) -> BookingOut:
    try:
        booking = await booking_svc.create_booking(
            db,
            customer_id=user.id,
            vendor_id=payload.vendor_id,
            service_id=payload.service_id,
            starts_at=payload.starts_at,
            notes=payload.notes,
            promo_code=payload.promo_code,
            gift_card_code=payload.gift_card_code,
            use_treatment_package=payload.use_treatment_package,
            treatment_package_id=payload.treatment_package_id,
            use_wellness_program=payload.use_wellness_program,
            parent_booking_id=payload.parent_booking_id,
        )
    except booking_svc.VendorNotApproved as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    except booking_svc.ServiceNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    except booking_svc.NoTreatmentSessions as e:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, str(e)) from None
    except booking_svc.NoWellnessProgramSessions as e:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, str(e)) from None
    except booking_svc.SlotUnavailable as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    except promo_svc.PromoNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    except promo_svc.PromoCapReached as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    except promo_svc.PromotionError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    except gc_svc.GiftCardNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    except gc_svc.GiftCardError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    await db.commit()
    await db.refresh(booking)
    return BookingOut.model_validate(booking)


@router.get("/{booking_id}/cancellation-quote", response_model=CancellationQuote)
async def cancellation_quote(
    booking_id: UUID, user: CurrentUser, db: DbSession
) -> CancellationQuote:
    booking = await db.scalar(
        select(Booking).where(
            Booking.id == booking_id,
            Booking.customer_id == user.id,
            Booking.deleted_at.is_(None),
        )
    )
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    will_charge, fee_cents, fee_currency, free_hours = await cancel_svc.quote_cancellation(
        db, booking
    )
    return CancellationQuote(
        will_charge_fee=will_charge,
        free_cancellation_hours=free_hours,
        fee_amount_cents=fee_cents,
        fee_currency=fee_currency,
    )


@router.get("/{booking_id}/reschedule-quote", response_model=RescheduleQuote)
async def reschedule_quote(
    booking_id: UUID, user: CurrentUser, db: DbSession
) -> RescheduleQuote:
    booking = await db.scalar(
        select(Booking).where(
            Booking.id == booking_id,
            Booking.customer_id == user.id,
            Booking.deleted_at.is_(None),
        )
    )
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    allowed, cutoff, hours = await booking_svc.can_reschedule(db, booking)
    return RescheduleQuote(
        can_reschedule=allowed,
        cutoff_hours=cutoff,
        hours_until_start=round(hours, 2),
    )


@router.post("/{booking_id}/reschedule", response_model=BookingOut)
async def reschedule_my_booking(
    booking_id: UUID,
    payload: BookingRescheduleIn,
    user: CurrentUser,
    db: DbSession,
) -> BookingOut:
    booking = await db.scalar(
        select(Booking).where(
            Booking.id == booking_id, Booking.deleted_at.is_(None)
        )
    )
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    try:
        booking = await booking_svc.reschedule_booking_by_customer(
            db,
            booking=booking,
            customer_id=user.id,
            new_starts_at=payload.starts_at,
        )
    except booking_svc.NotAuthorized as e:
        raise HTTPException(status.HTTP_403_FORBIDDEN, str(e)) from None
    except booking_svc.RescheduleNotAllowed as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    except booking_svc.ServiceNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    except booking_svc.SlotUnavailable as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    await db.refresh(booking)
    return BookingOut.model_validate(booking)


@router.post("/{booking_id}/cancel", response_model=BookingOut)
async def cancel_my_booking(
    booking_id: UUID,
    payload: CancelBookingIn,
    user: CurrentUser,
    db: DbSession,
) -> BookingOut:
    booking = await db.scalar(
        select(Booking).where(
            Booking.id == booking_id, Booking.deleted_at.is_(None)
        )
    )
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    try:
        booking, _fee = await cancel_svc.cancel_booking_by_customer(
            db, booking=booking, customer_id=user.id, reason=payload.reason
        )
    except cancel_svc.NotAuthorized as e:
        raise HTTPException(status.HTTP_403_FORBIDDEN, str(e)) from None
    except cancel_svc.BookingNotCancellable as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    await db.refresh(booking)
    return BookingOut.model_validate(booking)
