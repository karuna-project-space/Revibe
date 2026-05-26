from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.vendor import Vendor, VendorLocation
from app.db.models.vendor_location_image import VendorLocationImage
from app.schemas.search import PublicVendor, PublicVendorLocation
from app.schemas.vendor import (
    DocType,
    VendorCreateIn,
    VendorDetailOut,
    VendorDocumentOut,
    VendorLocationImageOut,
    VendorLocationIn,
    VendorLocationOut,
    VendorOut,
    VendorUpdateIn,
)
from app.services import storage as storage_module
from app.services import vendor as vendor_svc

router = APIRouter()

MAX_DOC_BYTES = 8 * 1024 * 1024  # 8 MB
ALLOWED_MIME = {"image/jpeg", "image/png", "image/webp", "application/pdf"}


async def _serialize_detail(db, detail) -> VendorDetailOut:
    vendor, locations, documents = detail
    # Load gallery images for all locations in one query, group by location_id.
    location_ids = [loc.id for loc in locations]
    images_by_loc: dict = {lid: [] for lid in location_ids}
    if location_ids:
        rows = list(
            await db.scalars(
                select(VendorLocationImage)
                .where(
                    VendorLocationImage.location_id.in_(location_ids),
                    VendorLocationImage.deleted_at.is_(None),
                )
                .order_by(
                    VendorLocationImage.sort_order, VendorLocationImage.created_at
                )
            )
        )
        for img in rows:
            images_by_loc.setdefault(img.location_id, []).append(img)

    serialized_locations = [
        VendorLocationOut(
            id=loc.id,
            region_id=loc.region_id,
            label=loc.label,
            address_line1=loc.address_line1,
            address_line2=loc.address_line2,
            city=loc.city,
            state=loc.state,
            country=loc.country,
            postal_code=loc.postal_code,
            lat=loc.lat,
            lng=loc.lng,
            is_primary=loc.is_primary,
            cover_image_url=loc.cover_image_url,
            gallery=[
                VendorLocationImageOut.model_validate(g)
                for g in images_by_loc.get(loc.id, [])
            ],
        )
        for loc in locations
    ]
    return VendorDetailOut(
        **VendorOut.model_validate(vendor).model_dump(),
        locations=serialized_locations,
        documents=[VendorDocumentOut.model_validate(doc) for doc in documents],
    )


@router.post("/me", response_model=VendorOut, status_code=status.HTTP_201_CREATED)
async def create_my_vendor(
    payload: VendorCreateIn, user: CurrentUser, db: DbSession
) -> VendorOut:
    try:
        vendor = await vendor_svc.create_vendor(db, user, payload)
    except vendor_svc.AlreadyHasVendor as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    await db.refresh(vendor)
    return VendorOut.model_validate(vendor)


@router.get("/me", response_model=VendorDetailOut)
async def get_my_vendor(user: CurrentUser, db: DbSession) -> VendorDetailOut:
    detail = await vendor_svc.get_owner_vendor_with_children(db, user.id)
    if detail is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    return await _serialize_detail(db, detail)


@router.patch("/me", response_model=VendorOut)
async def update_my_vendor(
    payload: VendorUpdateIn, user: CurrentUser, db: DbSession
) -> VendorOut:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    try:
        vendor = await vendor_svc.update_vendor(db, vendor, payload)
    except vendor_svc.InvalidTransition as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    await db.refresh(vendor)
    return VendorOut.model_validate(vendor)


@router.post(
    "/me/locations", response_model=VendorLocationOut, status_code=status.HTTP_201_CREATED
)
async def add_my_location(
    payload: VendorLocationIn, user: CurrentUser, db: DbSession
) -> VendorLocationOut:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    try:
        location = await vendor_svc.add_location(db, vendor, payload)
    except vendor_svc.InvalidTransition as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    await db.commit()
    await db.refresh(location)
    return VendorLocationOut.model_validate(location)


@router.post(
    "/me/documents", response_model=VendorDocumentOut, status_code=status.HTTP_201_CREATED
)
async def upload_my_document(
    user: CurrentUser,
    db: DbSession,
    doc_type: DocType = Form(...),
    file: UploadFile = File(...),
) -> VendorDocumentOut:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")

    if file.content_type not in ALLOWED_MIME:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            f"Unsupported mime '{file.content_type}'",
        )

    content = await file.read()
    if len(content) > MAX_DOC_BYTES:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            f"File exceeds {MAX_DOC_BYTES} bytes",
        )

    storage = storage_module.get_storage_provider()
    stored = await storage.save(
        prefix=f"vendors/{vendor.id}/kyc",
        file_name=file.filename or "document",
        content=content,
        mime_type=file.content_type,
    )

    doc = await vendor_svc.upsert_document(
        db,
        vendor,
        doc_type=doc_type,
        storage_key=stored.key,
        file_name=file.filename or "document",
        mime_type=file.content_type,
        size_bytes=len(content),
    )
    await db.commit()
    await db.refresh(doc)
    return VendorDocumentOut.model_validate(doc)


@router.post("/me/submit", response_model=VendorOut)
async def submit_my_vendor(user: CurrentUser, db: DbSession) -> VendorOut:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vendor profile for this user")
    try:
        vendor = await vendor_svc.submit_for_review(db, vendor)
    except vendor_svc.MissingRequirements as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e)) from None
    except vendor_svc.InvalidTransition as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await db.commit()
    await db.refresh(vendor)
    return VendorOut.model_validate(vendor)


@router.get("/{vendor_id}", response_model=PublicVendor)
async def get_public_vendor(vendor_id: UUID, db: DbSession) -> PublicVendor:
    """Public, unauthenticated vendor detail. Only approved vendors are visible."""
    vendor = await db.scalar(
        select(Vendor).where(
            Vendor.id == vendor_id,
            Vendor.status == "approved",
            Vendor.deleted_at.is_(None),
        )
    )
    if vendor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Vendor not found")

    locations = list(
        await db.scalars(
            select(VendorLocation)
            .where(
                VendorLocation.vendor_id == vendor.id, VendorLocation.deleted_at.is_(None)
            )
            .order_by(VendorLocation.is_primary.desc(), VendorLocation.created_at)
        )
    )
    serialized = [PublicVendorLocation.model_validate(loc) for loc in locations]
    primary = next((loc for loc in serialized if loc.is_primary), None)
    return PublicVendor(
        id=vendor.id,
        name=vendor.name,
        slug=vendor.slug,
        category=vendor.category,
        description=vendor.description,
        primary_location=primary,
        locations=serialized,
        rating_avg=float(vendor.rating_avg) if vendor.rating_avg is not None else None,
        rating_count=vendor.rating_count,
        min_service_price_cents=vendor.min_service_price_cents,
        max_service_price_cents=vendor.max_service_price_cents,
        cover_image_url=vendor.cover_image_url,
        created_at=vendor.created_at,
    )
