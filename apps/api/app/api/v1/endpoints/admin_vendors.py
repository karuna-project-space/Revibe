from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select

from app.api.deps import CurrentAdmin, DbSession
from app.db.models.vendor import Vendor, VendorDocument, VendorLocation
from app.schemas.vendor import (
    VendorDetailOut,
    VendorDocumentOut,
    VendorLocationOut,
    VendorOut,
    VendorRejectIn,
    VendorStatus,
)
from app.services import vendor as vendor_svc

router = APIRouter()


@router.get("/vendors", response_model=list[VendorOut])
async def list_vendors(
    admin: CurrentAdmin,
    db: DbSession,
    status_filter: Annotated[VendorStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[VendorOut]:
    stmt = select(Vendor).where(Vendor.deleted_at.is_(None))
    if status_filter:
        stmt = stmt.where(Vendor.status == status_filter)
    stmt = stmt.order_by(Vendor.submitted_at.desc().nullslast(), Vendor.created_at.desc())
    stmt = stmt.limit(limit).offset(offset)
    vendors = list(await db.scalars(stmt))
    return [VendorOut.model_validate(v) for v in vendors]


@router.get("/vendors/{vendor_id}", response_model=VendorDetailOut)
async def get_vendor(vendor_id: UUID, admin: CurrentAdmin, db: DbSession) -> VendorDetailOut:
    vendor = await db.scalar(
        select(Vendor).where(Vendor.id == vendor_id, Vendor.deleted_at.is_(None))
    )
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Vendor not found")
    locations = list(
        await db.scalars(
            select(VendorLocation)
            .where(VendorLocation.vendor_id == vendor.id, VendorLocation.deleted_at.is_(None))
            .order_by(VendorLocation.is_primary.desc(), VendorLocation.created_at)
        )
    )
    documents = list(
        await db.scalars(
            select(VendorDocument)
            .where(VendorDocument.vendor_id == vendor.id, VendorDocument.deleted_at.is_(None))
            .order_by(VendorDocument.created_at)
        )
    )
    return VendorDetailOut(
        **VendorOut.model_validate(vendor).model_dump(),
        locations=[VendorLocationOut.model_validate(loc) for loc in locations],
        documents=[VendorDocumentOut.model_validate(doc) for doc in documents],
    )


@router.post("/vendors/{vendor_id}/approve", response_model=VendorOut)
async def approve(vendor_id: UUID, admin: CurrentAdmin, db: DbSession) -> VendorOut:
    vendor = await db.scalar(
        select(Vendor).where(Vendor.id == vendor_id, Vendor.deleted_at.is_(None))
    )
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Vendor not found")
    try:
        vendor = await vendor_svc.approve_vendor(db, vendor, admin.id)
    except vendor_svc.InvalidTransition as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    await db.refresh(vendor)
    return VendorOut.model_validate(vendor)


@router.post("/vendors/{vendor_id}/reject", response_model=VendorOut)
async def reject(
    vendor_id: UUID, payload: VendorRejectIn, admin: CurrentAdmin, db: DbSession
) -> VendorOut:
    vendor = await db.scalar(
        select(Vendor).where(Vendor.id == vendor_id, Vendor.deleted_at.is_(None))
    )
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Vendor not found")
    try:
        vendor = await vendor_svc.reject_vendor(db, vendor, admin.id, payload.reason)
    except vendor_svc.InvalidTransition as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    await db.refresh(vendor)
    return VendorOut.model_validate(vendor)
