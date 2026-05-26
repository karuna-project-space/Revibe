"""Shop image management — cover + gallery — for the vendor's locations.

Uploads stream through the configured storage provider (local in dev, S3/
CloudFront in prod), exactly like KYC documents do.
"""

from uuid import UUID

from fastapi import APIRouter, File, HTTPException, UploadFile, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.vendor import VendorLocation
from app.db.models.vendor_location_image import VendorLocationImage
from app.schemas.vendor import VendorLocationImageOut, VendorLocationOut
from app.services import storage as storage_module
from app.services import vendor as vendor_svc

router = APIRouter()

MAX_IMAGE_BYTES = 8 * 1024 * 1024  # 8 MB
ALLOWED_IMAGE_MIME = {"image/jpeg", "image/png", "image/webp"}
MAX_GALLERY_IMAGES = 12


async def _location_for_owner(
    db, user_id: UUID, location_id: UUID
) -> VendorLocation:
    vendor = await vendor_svc.get_owner_vendor(db, user_id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    location = await db.scalar(
        select(VendorLocation).where(
            VendorLocation.id == location_id,
            VendorLocation.vendor_id == vendor.id,
            VendorLocation.deleted_at.is_(None),
        )
    )
    if location is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Location not found")
    return location


@router.put("/me/locations/{location_id}/cover", response_model=VendorLocationOut)
async def upload_location_cover(
    location_id: UUID,
    user: CurrentUser,
    db: DbSession,
    file: UploadFile = File(...),
) -> VendorLocationOut:
    location = await _location_for_owner(db, user.id, location_id)
    if file.content_type not in ALLOWED_IMAGE_MIME:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            f"Unsupported image type '{file.content_type}'",
        )
    content = await file.read()
    if len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            f"Image exceeds {MAX_IMAGE_BYTES} bytes",
        )

    storage = storage_module.get_storage_provider()
    stored = await storage.save(
        prefix=f"vendors/{location.vendor_id}/locations/{location.id}/cover",
        file_name=file.filename or "cover",
        content=content,
        mime_type=file.content_type,
    )
    location.cover_image_url = stored.url
    await db.flush()
    await db.commit()

    gallery = await _list_gallery(db, location.id)
    return _serialize_location(location, gallery)


@router.get(
    "/me/locations/{location_id}/gallery",
    response_model=list[VendorLocationImageOut],
)
async def list_location_gallery(
    location_id: UUID, user: CurrentUser, db: DbSession
) -> list[VendorLocationImageOut]:
    location = await _location_for_owner(db, user.id, location_id)
    rows = await _list_gallery(db, location.id)
    return [VendorLocationImageOut.model_validate(r) for r in rows]


@router.post(
    "/me/locations/{location_id}/gallery",
    response_model=VendorLocationImageOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_location_gallery_image(
    location_id: UUID,
    user: CurrentUser,
    db: DbSession,
    file: UploadFile = File(...),
) -> VendorLocationImageOut:
    location = await _location_for_owner(db, user.id, location_id)

    existing = await _list_gallery(db, location.id)
    if len(existing) >= MAX_GALLERY_IMAGES:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Gallery is full (max {MAX_GALLERY_IMAGES} images)",
        )
    if file.content_type not in ALLOWED_IMAGE_MIME:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            f"Unsupported image type '{file.content_type}'",
        )
    content = await file.read()
    if len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            f"Image exceeds {MAX_IMAGE_BYTES} bytes",
        )

    storage = storage_module.get_storage_provider()
    stored = await storage.save(
        prefix=f"vendors/{location.vendor_id}/locations/{location.id}/gallery",
        file_name=file.filename or "photo",
        content=content,
        mime_type=file.content_type,
    )
    next_sort = (max((r.sort_order for r in existing), default=-1)) + 1
    image = VendorLocationImage(
        location_id=location.id,
        storage_key=stored.key,
        url=stored.url,
        sort_order=next_sort,
    )
    db.add(image)
    await db.commit()
    await db.refresh(image)
    return VendorLocationImageOut.model_validate(image)


@router.delete(
    "/me/locations/{location_id}/gallery/{image_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_location_gallery_image(
    location_id: UUID,
    image_id: UUID,
    user: CurrentUser,
    db: DbSession,
) -> None:
    location = await _location_for_owner(db, user.id, location_id)
    image = await db.scalar(
        select(VendorLocationImage).where(
            VendorLocationImage.id == image_id,
            VendorLocationImage.location_id == location.id,
            VendorLocationImage.deleted_at.is_(None),
        )
    )
    if image is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gallery image not found")
    await db.delete(image)
    await db.commit()


async def _list_gallery(db, location_id: UUID) -> list[VendorLocationImage]:
    return list(
        await db.scalars(
            select(VendorLocationImage)
            .where(
                VendorLocationImage.location_id == location_id,
                VendorLocationImage.deleted_at.is_(None),
            )
            .order_by(VendorLocationImage.sort_order, VendorLocationImage.created_at)
        )
    )


def _serialize_location(
    location: VendorLocation, gallery: list[VendorLocationImage]
) -> VendorLocationOut:
    return VendorLocationOut(
        id=location.id,
        region_id=location.region_id,
        label=location.label,
        address_line1=location.address_line1,
        address_line2=location.address_line2,
        city=location.city,
        state=location.state,
        country=location.country,
        postal_code=location.postal_code,
        lat=location.lat,
        lng=location.lng,
        is_primary=location.is_primary,
        cover_image_url=location.cover_image_url,
        gallery=[VendorLocationImageOut.model_validate(g) for g in gallery],
    )
