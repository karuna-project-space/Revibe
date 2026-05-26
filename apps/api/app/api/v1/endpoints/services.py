from datetime import date as date_type
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.service import Service
from app.db.models.vendor import Vendor
from app.schemas.booking import (
    ServiceCreateIn,
    ServiceOut,
    ServiceUpdateIn,
    SlotOut,
    SlotsOut,
)
from app.services import booking as booking_svc
from app.services import vendor as vendor_svc

router = APIRouter()


async def _get_owner_vendor(db, user_id: UUID) -> Vendor | None:
    return await db.scalar(
        select(Vendor).where(Vendor.owner_user_id == user_id, Vendor.deleted_at.is_(None))
    )


# ---- Merchant endpoints (manage your own services) -----------------------------------

@router.post(
    "/vendors/me/services", response_model=ServiceOut, status_code=status.HTTP_201_CREATED
)
async def create_my_service(
    payload: ServiceCreateIn, user: CurrentUser, db: DbSession
) -> ServiceOut:
    vendor = await _get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    service = Service(vendor_id=vendor.id, **payload.model_dump())
    db.add(service)
    await db.flush()
    await vendor_svc.recompute_price_band(db, vendor.id)
    await db.commit()
    await db.refresh(service)
    return ServiceOut.model_validate(service)


@router.get("/vendors/me/services", response_model=list[ServiceOut])
async def list_my_services(user: CurrentUser, db: DbSession) -> list[ServiceOut]:
    vendor = await _get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    items = await db.scalars(
        select(Service)
        .where(Service.vendor_id == vendor.id, Service.deleted_at.is_(None))
        .order_by(Service.created_at)
    )
    return [ServiceOut.model_validate(s) for s in items]


@router.patch("/vendors/me/services/{service_id}", response_model=ServiceOut)
async def update_my_service(
    service_id: UUID, payload: ServiceUpdateIn, user: CurrentUser, db: DbSession
) -> ServiceOut:
    vendor = await _get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    service = await db.scalar(
        select(Service).where(
            Service.id == service_id,
            Service.vendor_id == vendor.id,
            Service.deleted_at.is_(None),
        )
    )
    if service is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(service, field, value)
    await db.flush()
    await vendor_svc.recompute_price_band(db, vendor.id)
    await db.commit()
    await db.refresh(service)
    return ServiceOut.model_validate(service)


# ---- Public/customer endpoints (browse and check slots) ------------------------------

@router.get("/vendors/{vendor_id}/services", response_model=list[ServiceOut])
async def list_vendor_services(vendor_id: UUID, db: DbSession) -> list[ServiceOut]:
    vendor = await db.scalar(
        select(Vendor).where(
            Vendor.id == vendor_id, Vendor.status == "approved", Vendor.deleted_at.is_(None)
        )
    )
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Vendor not found")
    items = await db.scalars(
        select(Service)
        .where(
            Service.vendor_id == vendor.id,
            Service.is_active.is_(True),
            Service.deleted_at.is_(None),
        )
        .order_by(Service.created_at)
    )
    return [ServiceOut.model_validate(s) for s in items]


@router.get(
    "/vendors/{vendor_id}/services/{service_id}/slots", response_model=SlotsOut
)
async def list_slots(
    vendor_id: UUID,
    service_id: UUID,
    db: DbSession,
    d: Annotated[date_type, Query(alias="date")],
) -> SlotsOut:
    try:
        slots = await booking_svc.available_slots(
            db, vendor_id=vendor_id, service_id=service_id, d=d
        )
    except booking_svc.ServiceNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    return SlotsOut(
        service_id=service_id,
        date=d,
        slots=[SlotOut(starts_at=s, ends_at=e) for s, e in slots],
    )
