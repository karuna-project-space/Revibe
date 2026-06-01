"""Merchant + public endpoints for staff, credentials, and amenities.

Route order matters: every `/vendors/me/...` route is registered before the
`/vendors/{vendor_id}/...` routes so FastAPI matches the literal `me`
instead of treating it as a UUID parameter.
"""

from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.staff import VendorStaffCredential
from app.db.models.vendor import Vendor
from app.schemas.staff import (
    AmenityDef,
    StaffCredentialIn,
    StaffCredentialOut,
    StaffMemberIn,
    StaffMemberOut,
    StaffMemberUpdateIn,
    VendorAmenitiesUpdateIn,
    VendorAmenityOut,
)
from app.services import staff as staff_svc
from app.services import vendor as vendor_svc
from app.services.amenity import AMENITY_CATALOG

router = APIRouter()


async def _serialize_staff(db, staff) -> StaffMemberOut:
    creds = await staff_svc.list_credentials(db, staff.id)
    base = StaffMemberOut.model_validate(staff).model_dump()
    base["credentials"] = [StaffCredentialOut.model_validate(c) for c in creds]
    return StaffMemberOut.model_validate(base)


async def _my_vendor(db, user_id: UUID) -> Vendor:
    v = await vendor_svc.get_owner_vendor(db, user_id)
    if v is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "No vendor profile for this user"
        )
    return v


# ============================================================
# Static + merchant routes FIRST so `/vendors/me/...` doesn't get matched
# by the `/vendors/{vendor_id}/...` public routes below.
# ============================================================


@router.get("/amenities/catalog", response_model=list[AmenityDef])
def amenity_catalog() -> list[AmenityDef]:
    return [AmenityDef(**a) for a in AMENITY_CATALOG]


# ---- Merchant: staff CRUD ------------------------------------------------


@router.get("/vendors/me/staff", response_model=list[StaffMemberOut])
async def list_my_staff(
    user: CurrentUser, db: DbSession
) -> list[StaffMemberOut]:
    v = await _my_vendor(db, user.id)
    rows = await staff_svc.list_staff(db, v.id)
    creds_by_id = await staff_svc.credentials_by_staff(
        db, [s.id for s in rows]
    )
    out: list[StaffMemberOut] = []
    for s in rows:
        base = StaffMemberOut.model_validate(s).model_dump()
        base["credentials"] = [
            StaffCredentialOut.model_validate(c)
            for c in creds_by_id.get(s.id, [])
        ]
        out.append(StaffMemberOut.model_validate(base))
    return out


@router.post(
    "/vendors/me/staff",
    response_model=StaffMemberOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_my_staff(
    payload: StaffMemberIn, user: CurrentUser, db: DbSession
) -> StaffMemberOut:
    v = await _my_vendor(db, user.id)
    staff = await staff_svc.create_staff(db, vendor_id=v.id, payload=payload)
    await db.commit()
    await db.refresh(staff)
    return await _serialize_staff(db, staff)


@router.patch("/vendors/me/staff/{staff_id}", response_model=StaffMemberOut)
async def update_my_staff(
    staff_id: UUID,
    payload: StaffMemberUpdateIn,
    user: CurrentUser,
    db: DbSession,
) -> StaffMemberOut:
    v = await _my_vendor(db, user.id)
    staff = await staff_svc.get_staff_for_vendor(db, v.id, staff_id)
    if staff is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Staff member not found")
    staff = await staff_svc.update_staff(db, staff=staff, payload=payload)
    await db.commit()
    return await _serialize_staff(db, staff)


@router.delete(
    "/vendors/me/staff/{staff_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_my_staff(
    staff_id: UUID, user: CurrentUser, db: DbSession
) -> None:
    v = await _my_vendor(db, user.id)
    staff = await staff_svc.get_staff_for_vendor(db, v.id, staff_id)
    if staff is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Staff member not found")
    await staff_svc.delete_staff(db, staff=staff)
    await db.commit()


# ---- Merchant: credentials ----------------------------------------------


@router.post(
    "/vendors/me/staff/{staff_id}/credentials",
    response_model=StaffCredentialOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_credential(
    staff_id: UUID,
    payload: StaffCredentialIn,
    user: CurrentUser,
    db: DbSession,
) -> StaffCredentialOut:
    v = await _my_vendor(db, user.id)
    staff = await staff_svc.get_staff_for_vendor(db, v.id, staff_id)
    if staff is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Staff member not found")
    c = await staff_svc.add_credential(db, staff=staff, payload=payload)
    await db.commit()
    await db.refresh(c)
    return StaffCredentialOut.model_validate(c)


@router.delete(
    "/vendors/me/staff/{staff_id}/credentials/{credential_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_credential(
    staff_id: UUID,
    credential_id: UUID,
    user: CurrentUser,
    db: DbSession,
) -> None:
    v = await _my_vendor(db, user.id)
    staff = await staff_svc.get_staff_for_vendor(db, v.id, staff_id)
    if staff is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Staff member not found")
    cred = await db.scalar(
        select(VendorStaffCredential).where(
            VendorStaffCredential.id == credential_id,
            VendorStaffCredential.staff_id == staff.id,
        )
    )
    if cred is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Credential not found")
    await staff_svc.delete_credential(db, credential=cred)
    await db.commit()


# ---- Merchant: amenities -------------------------------------------------


@router.get("/vendors/me/amenities", response_model=list[VendorAmenityOut])
async def list_my_amenities(
    user: CurrentUser, db: DbSession
) -> list[VendorAmenityOut]:
    v = await _my_vendor(db, user.id)
    rows = await staff_svc.list_amenities(db, v.id)
    return [VendorAmenityOut.model_validate(r) for r in rows]


@router.put(
    "/vendors/me/amenities", response_model=list[VendorAmenityOut]
)
async def replace_my_amenities(
    payload: VendorAmenitiesUpdateIn, user: CurrentUser, db: DbSession
) -> list[VendorAmenityOut]:
    v = await _my_vendor(db, user.id)
    try:
        rows = await staff_svc.replace_amenities(
            db, vendor_id=v.id, items=payload.amenities
        )
    except staff_svc.AmenityKeyUnknown as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    await db.commit()
    return [VendorAmenityOut.model_validate(r) for r in rows]


# ============================================================
# Public routes — `{vendor_id}` as a UUID path param.
# Registered AFTER the merchant `/me/...` routes above.
# ============================================================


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


@router.get("/vendors/{vendor_id}/staff", response_model=list[StaffMemberOut])
async def public_list_staff(
    vendor_id: UUID, db: DbSession
) -> list[StaffMemberOut]:
    await _approved_vendor_or_404(db, vendor_id)
    rows = await staff_svc.list_staff(db, vendor_id, active_only=True)
    creds_by_id = await staff_svc.credentials_by_staff(
        db, [s.id for s in rows]
    )
    out: list[StaffMemberOut] = []
    for s in rows:
        base = StaffMemberOut.model_validate(s).model_dump()
        base["credentials"] = [
            StaffCredentialOut.model_validate(c)
            for c in creds_by_id.get(s.id, [])
        ]
        out.append(StaffMemberOut.model_validate(base))
    return out


@router.get(
    "/vendors/{vendor_id}/amenities", response_model=list[VendorAmenityOut]
)
async def public_list_amenities(
    vendor_id: UUID, db: DbSession
) -> list[VendorAmenityOut]:
    await _approved_vendor_or_404(db, vendor_id)
    rows = await staff_svc.list_amenities(db, vendor_id)
    return [VendorAmenityOut.model_validate(r) for r in rows]
