"""Wellness Program endpoints — merchant CRUD, public list, customer purchase.

Route order matters: literal `/vendors/me/...` routes are registered before
the `/vendors/{vendor_id}/...` public ones so FastAPI matches `me` correctly.
"""

from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.service import Service
from app.db.models.vendor import Vendor
from app.db.models.wellness_program import VendorWellnessProgram
from app.schemas.wellness_program import (
    CustomerWellnessProgramCreditOut,
    CustomerWellnessProgramOut,
    WellnessProgramIn,
    WellnessProgramItemOut,
    WellnessProgramItemsReplaceIn,
    WellnessProgramOut,
    WellnessProgramUpdateIn,
)
from app.services import vendor as vendor_svc
from app.services import wellness_program as wp_svc

router = APIRouter()


async def _my_vendor(db, user_id: UUID) -> Vendor:
    v = await vendor_svc.get_owner_vendor(db, user_id)
    if v is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "No vendor profile for this user"
        )
    return v


async def _approved_vendor_or_404(db, vendor_id: UUID) -> Vendor:
    v = await db.scalar(
        select(Vendor).where(
            Vendor.id == vendor_id,
            Vendor.status == "approved",
            Vendor.deleted_at.is_(None),
        )
    )
    if v is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Vendor not found")
    return v


async def _service_name_map(db, service_ids: set[UUID]) -> dict[UUID, str]:
    if not service_ids:
        return {}
    return {
        sid: name
        for sid, name in (
            await db.execute(
                select(Service.id, Service.name).where(
                    Service.id.in_(service_ids)
                )
            )
        ).all()
    }


async def _serialize_program(
    db, program, *, items=None
) -> WellnessProgramOut:
    if items is None:
        items = await wp_svc.list_items(db, program.id)
    names = await _service_name_map(db, {it.service_id for it in items})
    base = WellnessProgramOut.model_validate(program).model_dump()
    base["items"] = [
        {
            "id": it.id,
            "service_id": it.service_id,
            "quantity": it.quantity,
            "position": it.position,
            "service_name": names.get(it.service_id),
        }
        for it in items
    ]
    return WellnessProgramOut.model_validate(base)


# ============================================================
# Merchant: program CRUD + items
# ============================================================


@router.get(
    "/vendors/me/wellness-programs", response_model=list[WellnessProgramOut]
)
async def list_my_programs(
    user: CurrentUser, db: DbSession
) -> list[WellnessProgramOut]:
    v = await _my_vendor(db, user.id)
    programs = await wp_svc.list_programs(db, v.id)
    items_by = await wp_svc.items_by_program(db, [p.id for p in programs])
    return [
        await _serialize_program(db, p, items=items_by.get(p.id, []))
        for p in programs
    ]


@router.post(
    "/vendors/me/wellness-programs",
    response_model=WellnessProgramOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_my_program(
    payload: WellnessProgramIn, user: CurrentUser, db: DbSession
) -> WellnessProgramOut:
    v = await _my_vendor(db, user.id)
    p = await wp_svc.create_program(db, vendor_id=v.id, payload=payload)
    await db.commit()
    return await _serialize_program(db, p, items=[])


@router.patch(
    "/vendors/me/wellness-programs/{program_id}",
    response_model=WellnessProgramOut,
)
async def update_my_program(
    program_id: UUID,
    payload: WellnessProgramUpdateIn,
    user: CurrentUser,
    db: DbSession,
) -> WellnessProgramOut:
    v = await _my_vendor(db, user.id)
    p = await wp_svc.get_program_for_vendor(db, v.id, program_id)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Program not found")
    p = await wp_svc.update_program(db, program=p, payload=payload)
    await db.commit()
    return await _serialize_program(db, p)


@router.delete(
    "/vendors/me/wellness-programs/{program_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_my_program(
    program_id: UUID, user: CurrentUser, db: DbSession
) -> None:
    v = await _my_vendor(db, user.id)
    p = await wp_svc.get_program_for_vendor(db, v.id, program_id)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Program not found")
    await wp_svc.delete_program(db, program=p)
    await db.commit()


@router.put(
    "/vendors/me/wellness-programs/{program_id}/items",
    response_model=list[WellnessProgramItemOut],
)
async def replace_my_program_items(
    program_id: UUID,
    payload: WellnessProgramItemsReplaceIn,
    user: CurrentUser,
    db: DbSession,
) -> list[WellnessProgramItemOut]:
    v = await _my_vendor(db, user.id)
    p = await wp_svc.get_program_for_vendor(db, v.id, program_id)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Program not found")
    try:
        rows = await wp_svc.replace_items(db, program=p, items=payload.items)
    except wp_svc.ServiceMismatch as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    await db.commit()
    names = await _service_name_map(db, {r.service_id for r in rows})
    return [
        WellnessProgramItemOut(
            id=r.id,
            service_id=r.service_id,
            quantity=r.quantity,
            position=r.position,
            service_name=names.get(r.service_id),
        )
        for r in rows
    ]


# ============================================================
# Customer: my programs + their per-service credit pools
# ============================================================


@router.get(
    "/wellness-programs/me",
    response_model=list[CustomerWellnessProgramOut],
)
async def list_my_purchased_programs(
    user: CurrentUser,
    db: DbSession,
    vendor_id: UUID | None = None,
    active_only: bool = False,
) -> list[CustomerWellnessProgramOut]:
    rows = await wp_svc.list_customer_programs(
        db, user.id, vendor_id=vendor_id, active_only=active_only
    )
    if not rows:
        return []
    credits_by = await wp_svc.credits_by_customer_program(
        db, [r.id for r in rows]
    )
    # Enrich with program + vendor + service names.
    program_ids = {r.program_id for r in rows}
    vendor_ids = {r.vendor_id for r in rows}
    service_ids = {
        c.service_id for credits in credits_by.values() for c in credits
    }
    programs = {
        p.id: p
        for p in await db.scalars(
            select(VendorWellnessProgram).where(
                VendorWellnessProgram.id.in_(program_ids)
            )
        )
    }
    vendor_names = {
        vid: name
        for vid, name in (
            await db.execute(
                select(Vendor.id, Vendor.name).where(Vendor.id.in_(vendor_ids))
            )
        ).all()
    }
    service_names = await _service_name_map(db, service_ids)

    out: list[CustomerWellnessProgramOut] = []
    for r in rows:
        out.append(
            CustomerWellnessProgramOut(
                id=r.id,
                vendor_id=r.vendor_id,
                program_id=r.program_id,
                purchased_at=r.purchased_at,
                expires_at=r.expires_at,
                status=r.status,
                program_name=programs[r.program_id].name
                if r.program_id in programs
                else None,
                vendor_name=vendor_names.get(r.vendor_id),
                credits=[
                    CustomerWellnessProgramCreditOut(
                        id=c.id,
                        service_id=c.service_id,
                        total=c.total,
                        remaining=c.remaining,
                        service_name=service_names.get(c.service_id),
                    )
                    for c in credits_by.get(r.id, [])
                ],
            )
        )
    return out


# ============================================================
# Public: vendor program list + purchase
# ============================================================


@router.get(
    "/vendors/{vendor_id}/wellness-programs",
    response_model=list[WellnessProgramOut],
)
async def public_list_programs(
    vendor_id: UUID, db: DbSession
) -> list[WellnessProgramOut]:
    await _approved_vendor_or_404(db, vendor_id)
    programs = await wp_svc.list_programs(db, vendor_id, active_only=True)
    items_by = await wp_svc.items_by_program(db, [p.id for p in programs])
    return [
        await _serialize_program(db, p, items=items_by.get(p.id, []))
        for p in programs
    ]


@router.post(
    "/vendors/{vendor_id}/wellness-programs/{program_id}/purchase",
    response_model=CustomerWellnessProgramOut,
    status_code=status.HTTP_201_CREATED,
)
async def purchase_program(
    vendor_id: UUID,
    program_id: UUID,
    user: CurrentUser,
    db: DbSession,
) -> CustomerWellnessProgramOut:
    await _approved_vendor_or_404(db, vendor_id)
    p = await wp_svc.get_program_for_vendor(db, vendor_id, program_id)
    if p is None or not p.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Program not found")
    try:
        cp, credits = await wp_svc.purchase_program(
            db, customer_id=user.id, program=p
        )
    except wp_svc.NoSessionsAvailable as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    await db.commit()
    service_names = await _service_name_map(db, {c.service_id for c in credits})
    vendor = await db.scalar(select(Vendor).where(Vendor.id == vendor_id))
    return CustomerWellnessProgramOut(
        id=cp.id,
        vendor_id=cp.vendor_id,
        program_id=cp.program_id,
        purchased_at=cp.purchased_at,
        expires_at=cp.expires_at,
        status=cp.status,
        program_name=p.name,
        vendor_name=vendor.name if vendor else None,
        credits=[
            CustomerWellnessProgramCreditOut(
                id=c.id,
                service_id=c.service_id,
                total=c.total,
                remaining=c.remaining,
                service_name=service_names.get(c.service_id),
            )
            for c in credits
        ],
    )
