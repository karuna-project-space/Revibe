"""Treatment-package endpoints: merchant CRUD, public list, customer purchase.

Route order matters: every `/vendors/me/...` route is registered before the
`/vendors/{vendor_id}/...` public routes so FastAPI matches the literal `me`
instead of treating it as a UUID parameter.
"""

from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.service import Service
from app.db.models.vendor import Vendor
from app.schemas.treatment import (
    CustomerTreatmentPackageOut,
    TreatmentPackageIn,
    TreatmentPackageOut,
    TreatmentPackageUpdateIn,
)
from app.services import treatment as treatment_svc
from app.services import vendor as vendor_svc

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


# ============================================================
# Merchant: treatment package CRUD
# ============================================================


@router.get(
    "/vendors/me/treatment-packages", response_model=list[TreatmentPackageOut]
)
async def list_my_treatment_packages(
    user: CurrentUser, db: DbSession
) -> list[TreatmentPackageOut]:
    v = await _my_vendor(db, user.id)
    rows = await treatment_svc.list_packages(db, v.id)
    return [TreatmentPackageOut.model_validate(r) for r in rows]


@router.post(
    "/vendors/me/treatment-packages",
    response_model=TreatmentPackageOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_my_treatment_package(
    payload: TreatmentPackageIn, user: CurrentUser, db: DbSession
) -> TreatmentPackageOut:
    v = await _my_vendor(db, user.id)
    try:
        p = await treatment_svc.create_package(db, vendor_id=v.id, payload=payload)
    except treatment_svc.ServiceMismatch as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    await db.commit()
    return TreatmentPackageOut.model_validate(p)


@router.patch(
    "/vendors/me/treatment-packages/{package_id}",
    response_model=TreatmentPackageOut,
)
async def update_my_treatment_package(
    package_id: UUID,
    payload: TreatmentPackageUpdateIn,
    user: CurrentUser,
    db: DbSession,
) -> TreatmentPackageOut:
    v = await _my_vendor(db, user.id)
    p = await treatment_svc.get_package_for_vendor(db, v.id, package_id)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Package not found")
    p = await treatment_svc.update_package(db, package=p, payload=payload)
    await db.commit()
    return TreatmentPackageOut.model_validate(p)


@router.delete(
    "/vendors/me/treatment-packages/{package_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_my_treatment_package(
    package_id: UUID, user: CurrentUser, db: DbSession
) -> None:
    v = await _my_vendor(db, user.id)
    p = await treatment_svc.get_package_for_vendor(db, v.id, package_id)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Package not found")
    await treatment_svc.delete_package(db, package=p)
    await db.commit()


# ============================================================
# Customer: my purchased courses
# ============================================================


@router.get(
    "/treatment-packages/me", response_model=list[CustomerTreatmentPackageOut]
)
async def list_my_courses(
    user: CurrentUser,
    db: DbSession,
    vendor_id: UUID | None = None,
    service_id: UUID | None = None,
    active_only: bool = False,
) -> list[CustomerTreatmentPackageOut]:
    rows = await treatment_svc.list_customer_packages(
        db,
        user.id,
        vendor_id=vendor_id,
        service_id=service_id,
        active_only=active_only,
    )
    if not rows:
        return []
    vendor_names = {
        vid: name
        for vid, name in (
            await db.execute(
                select(Vendor.id, Vendor.name).where(
                    Vendor.id.in_({r.vendor_id for r in rows})
                )
            )
        ).all()
    }
    service_names = {
        sid: name
        for sid, name in (
            await db.execute(
                select(Service.id, Service.name).where(
                    Service.id.in_({r.service_id for r in rows})
                )
            )
        ).all()
    }
    out: list[CustomerTreatmentPackageOut] = []
    for r in rows:
        o = CustomerTreatmentPackageOut.model_validate(r)
        o.vendor_name = vendor_names.get(r.vendor_id)
        o.service_name = service_names.get(r.service_id)
        out.append(o)
    return out


# ============================================================
# Public: vendor treatment packages + purchase
# ============================================================


@router.get(
    "/vendors/{vendor_id}/treatment-packages",
    response_model=list[TreatmentPackageOut],
)
async def public_list_treatment_packages(
    vendor_id: UUID, db: DbSession
) -> list[TreatmentPackageOut]:
    await _approved_vendor_or_404(db, vendor_id)
    rows = await treatment_svc.list_packages(db, vendor_id, active_only=True)
    return [TreatmentPackageOut.model_validate(r) for r in rows]


@router.post(
    "/vendors/{vendor_id}/treatment-packages/{package_id}/purchase",
    response_model=CustomerTreatmentPackageOut,
    status_code=status.HTTP_201_CREATED,
)
async def purchase_treatment_package(
    vendor_id: UUID,
    package_id: UUID,
    user: CurrentUser,
    db: DbSession,
) -> CustomerTreatmentPackageOut:
    await _approved_vendor_or_404(db, vendor_id)
    pkg = await treatment_svc.get_package_for_vendor(db, vendor_id, package_id)
    if pkg is None or not pkg.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Package not found")
    cp = await treatment_svc.purchase_package(db, customer_id=user.id, package=pkg)
    await db.commit()
    return CustomerTreatmentPackageOut.model_validate(cp)
