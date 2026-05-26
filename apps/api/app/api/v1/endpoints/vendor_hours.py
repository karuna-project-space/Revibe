from fastapi import APIRouter, HTTPException, status

from app.api.deps import CurrentUser, DbSession
from app.schemas.vendor_hours import VendorHoursDayOut, VendorHoursUpdateIn
from app.services import vendor as vendor_svc
from app.services import vendor_hours as hours_svc

router = APIRouter()


@router.get("/me/hours", response_model=list[VendorHoursDayOut])
async def get_my_hours(user: CurrentUser, db: DbSession) -> list[VendorHoursDayOut]:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    rows = await hours_svc.list_hours(db, vendor.id)
    return [VendorHoursDayOut.model_validate(r) for r in rows]


@router.put("/me/hours", response_model=list[VendorHoursDayOut])
async def update_my_hours(
    payload: VendorHoursUpdateIn, user: CurrentUser, db: DbSession
) -> list[VendorHoursDayOut]:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    rows = await hours_svc.replace_hours(db, vendor.id, payload.days)
    await db.commit()
    return [VendorHoursDayOut.model_validate(r) for r in rows]
