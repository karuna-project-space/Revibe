from uuid import UUID

from fastapi import APIRouter, HTTPException, status

from app.api.deps import CurrentUser, DbSession
from app.schemas.vendor_region import VendorRegionIn, VendorRegionOut
from app.services import vendor as vendor_svc
from app.services import vendor_region as region_svc

router = APIRouter()


@router.get("/me/regions", response_model=list[VendorRegionOut])
async def list_my_regions(
    user: CurrentUser, db: DbSession
) -> list[VendorRegionOut]:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    rows = await region_svc.list_for_vendor(db, vendor.id)
    return [VendorRegionOut.model_validate(r) for r in rows]


@router.post(
    "/me/regions",
    response_model=VendorRegionOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_my_region(
    payload: VendorRegionIn, user: CurrentUser, db: DbSession
) -> VendorRegionOut:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    try:
        region = await region_svc.add_region(
            db,
            vendor_id=vendor.id,
            country=payload.country,
            currency=payload.currency,
            is_primary=payload.is_primary,
        )
    except region_svc.UnknownCountry as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    except region_svc.RegionExists as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    await db.refresh(region)
    return VendorRegionOut.model_validate(region)


@router.delete("/me/regions/{region_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_my_region(
    region_id: UUID, user: CurrentUser, db: DbSession
) -> None:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    try:
        await region_svc.remove_region(
            db, vendor_id=vendor.id, region_id=region_id
        )
    except region_svc.CannotRemoveLastRegion as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()


@router.patch(
    "/me/regions/{region_id}/primary", response_model=VendorRegionOut
)
async def set_primary_region(
    region_id: UUID, user: CurrentUser, db: DbSession
) -> VendorRegionOut:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    try:
        region = await region_svc.set_primary(
            db, vendor_id=vendor.id, region_id=region_id
        )
    except region_svc.RegionError as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    await db.commit()
    return VendorRegionOut.model_validate(region)
