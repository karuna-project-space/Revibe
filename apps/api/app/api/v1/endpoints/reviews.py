from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.vendor import Vendor
from app.schemas.review import ReviewCreateIn, ReviewOut, VendorRating
from app.services import review as review_svc

router = APIRouter()


@router.post(
    "/bookings/{booking_id}/review",
    response_model=ReviewOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_review_for_booking(
    booking_id: UUID,
    payload: ReviewCreateIn,
    user: CurrentUser,
    db: DbSession,
) -> ReviewOut:
    try:
        review, _vendor = await review_svc.upsert_review_for_booking(
            db,
            booking_id=booking_id,
            customer_id=user.id,
            rating=payload.rating,
            body=payload.body,
        )
    except review_svc.BookingNotEligible as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    except review_svc.AlreadyReviewed as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    await db.refresh(review)
    return ReviewOut.model_validate(review)


@router.get("/vendors/{vendor_id}/reviews", response_model=list[ReviewOut])
async def list_vendor_reviews(
    vendor_id: UUID,
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[ReviewOut]:
    rows = await review_svc.list_reviews_for_vendor(
        db, vendor_id=vendor_id, limit=limit, offset=offset
    )
    return [ReviewOut.model_validate(r) for r in rows]


@router.get("/vendors/{vendor_id}/rating", response_model=VendorRating)
async def get_vendor_rating(vendor_id: UUID, db: DbSession) -> VendorRating:
    vendor = await db.scalar(
        select(Vendor).where(Vendor.id == vendor_id, Vendor.deleted_at.is_(None))
    )
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Vendor not found")
    return VendorRating(
        rating_avg=float(vendor.rating_avg) if vendor.rating_avg is not None else None,
        rating_count=vendor.rating_count,
    )


@router.get("/reviews/me", response_model=list[ReviewOut])
async def list_my_reviews(user: CurrentUser, db: DbSession) -> list[ReviewOut]:
    rows = await review_svc.list_reviews_by_customer(db, customer_id=user.id)
    return [ReviewOut.model_validate(r) for r in rows]
