import re
from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.user import User
from app.db.models.vendor import Vendor, VendorDocument, VendorLocation
from app.schemas.vendor import (
    VendorCreateIn,
    VendorLocationIn,
    VendorUpdateIn,
)
from app.services import search as search_svc

# Required documents before a vendor can submit for review.
# Drives both submit-for-review validation and the merchant Documents UI.
REQUIRED_DOC_TYPES = {
    "company_registration",
    "gst_certificate",
    "pan",
    "tax_certificate",
}


class VendorError(Exception):
    """Domain error for vendor flow violations."""


class AlreadyHasVendor(VendorError):
    pass


class InvalidTransition(VendorError):
    pass


class MissingRequirements(VendorError):
    pass


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "vendor"
    return f"{base}-{uuid4().hex[:6]}"


async def get_owner_vendor(db: AsyncSession, user_id: UUID) -> Vendor | None:
    return await db.scalar(
        select(Vendor).where(Vendor.owner_user_id == user_id, Vendor.deleted_at.is_(None))
    )


async def get_owner_vendor_with_children(
    db: AsyncSession, user_id: UUID
) -> tuple[Vendor, list[VendorLocation], list[VendorDocument]] | None:
    vendor = await db.scalar(
        select(Vendor).where(Vendor.owner_user_id == user_id, Vendor.deleted_at.is_(None))
    )
    if vendor is None:
        return None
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
    return vendor, locations, documents


async def create_vendor(db: AsyncSession, owner: User, data: VendorCreateIn) -> Vendor:
    existing = await db.scalar(
        select(Vendor).where(Vendor.owner_user_id == owner.id, Vendor.deleted_at.is_(None))
    )
    if existing is not None:
        raise AlreadyHasVendor("Owner already has a vendor profile")

    vendor = Vendor(
        owner_user_id=owner.id,
        name=data.name,
        slug=_slugify(data.name),
        category=data.category,
        description=data.description,
        contact_email=data.contact_email,
        contact_phone=data.contact_phone,
        status="draft",
    )
    db.add(vendor)

    if owner.role == "customer":
        owner.role = "vendor_owner"

    await db.flush()
    return vendor


async def update_vendor(db: AsyncSession, vendor: Vendor, data: VendorUpdateIn) -> Vendor:
    if vendor.status not in ("draft", "rejected"):
        raise InvalidTransition("Vendor profile is locked while under review or after approval")
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(vendor, field, value)
    await db.flush()
    return vendor


async def add_location(
    db: AsyncSession, vendor: Vendor, data: VendorLocationIn
) -> VendorLocation:
    # Validate that the region exists, is this vendor's, and matches the
    # location's country. The country check prevents accidentally tagging a
    # London shop to the US region — currency would diverge from location.
    from app.db.models.vendor_region import VendorRegion

    region = await db.scalar(
        select(VendorRegion).where(
            VendorRegion.id == data.region_id,
            VendorRegion.vendor_id == vendor.id,
            VendorRegion.deleted_at.is_(None),
        )
    )
    if region is None:
        raise InvalidTransition("region_id does not belong to this vendor")
    if region.country.upper() != data.country.upper():
        raise InvalidTransition(
            f"Location country '{data.country}' must match region country '{region.country}'"
        )

    payload = data.model_dump()

    existing_primaries = list(
        await db.scalars(
            select(VendorLocation).where(
                VendorLocation.vendor_id == vendor.id,
                VendorLocation.is_primary.is_(True),
                VendorLocation.deleted_at.is_(None),
            )
        )
    )

    if data.is_primary:
        for loc in existing_primaries:
            loc.is_primary = False
    elif not existing_primaries:
        # First location: auto-promote to primary
        payload["is_primary"] = True

    location = VendorLocation(vendor_id=vendor.id, **payload)
    db.add(location)
    await db.flush()
    return location


async def submit_for_review(db: AsyncSession, vendor: Vendor) -> Vendor:
    from app.db.models.vendor_region import VendorRegion

    if vendor.status not in ("draft", "rejected"):
        raise InvalidTransition(f"Cannot submit a vendor in status '{vendor.status}'")

    regions = list(
        await db.scalars(
            select(VendorRegion).where(
                VendorRegion.vendor_id == vendor.id,
                VendorRegion.deleted_at.is_(None),
            )
        )
    )
    if not regions:
        raise MissingRequirements("At least one operating region is required")

    locations = list(
        await db.scalars(
            select(VendorLocation).where(
                VendorLocation.vendor_id == vendor.id,
                VendorLocation.deleted_at.is_(None),
            )
        )
    )
    if not locations:
        raise MissingRequirements("At least one location is required")

    # Every declared region needs at least one location with a cover image.
    locations_by_region: dict = {}
    for loc in locations:
        if loc.region_id:
            locations_by_region.setdefault(loc.region_id, []).append(loc)

    missing_regions: list[str] = []
    missing_covers: list[str] = []
    for r in regions:
        shops = locations_by_region.get(r.id, [])
        if not shops:
            missing_regions.append(r.country)
        elif not any(s.cover_image_url for s in shops):
            missing_covers.append(r.country)
    if missing_regions:
        raise MissingRequirements(
            f"Each operating region needs at least one shop. Missing: {sorted(missing_regions)}"
        )
    if missing_covers:
        raise MissingRequirements(
            f"Each shop needs a cover image. Missing in: {sorted(missing_covers)}"
        )

    docs = await db.scalars(
        select(VendorDocument).where(
            VendorDocument.vendor_id == vendor.id, VendorDocument.deleted_at.is_(None)
        )
    )
    have = {d.doc_type for d in docs}
    missing = REQUIRED_DOC_TYPES - have
    if missing:
        raise MissingRequirements(f"Missing required documents: {sorted(missing)}")

    # Category-driven flow gate: subscription-first vendors need at least one
    # active plan; booking-first vendors need at least one active service.
    # Both have lighter requirements on the "other" half (it's allowed but
    # not required), see schemas/vendor.py::CATEGORY_FLOW.
    from app.db.models.service import Service
    from app.db.models.subscription import SubscriptionPlan
    from app.schemas.vendor import flow_for_category

    if flow_for_category(vendor.category) == "subscription":
        has_plan = await db.scalar(
            select(SubscriptionPlan.id).where(
                SubscriptionPlan.vendor_id == vendor.id,
                SubscriptionPlan.is_active.is_(True),
                SubscriptionPlan.deleted_at.is_(None),
            )
        )
        if not has_plan:
            raise MissingRequirements(
                f"{vendor.category} vendors must publish at least one active subscription plan"
            )
    else:
        has_service = await db.scalar(
            select(Service.id).where(
                Service.vendor_id == vendor.id,
                Service.is_active.is_(True),
                Service.deleted_at.is_(None),
            )
        )
        if not has_service:
            raise MissingRequirements(
                "At least one active service is required before submitting"
            )

    vendor.status = "pending_review"
    vendor.submitted_at = datetime.now(UTC)
    vendor.rejection_reason = None
    await db.flush()
    return vendor


async def approve_vendor(db: AsyncSession, vendor: Vendor, reviewer_id: UUID) -> Vendor:
    if vendor.status != "pending_review":
        raise InvalidTransition(f"Cannot approve a vendor in status '{vendor.status}'")
    vendor.status = "approved"
    vendor.reviewed_at = datetime.now(UTC)
    vendor.reviewed_by = reviewer_id
    vendor.rejection_reason = None
    await db.flush()
    await _index(db, vendor)
    return vendor


async def reject_vendor(
    db: AsyncSession, vendor: Vendor, reviewer_id: UUID, reason: str
) -> Vendor:
    if vendor.status != "pending_review":
        raise InvalidTransition(f"Cannot reject a vendor in status '{vendor.status}'")
    vendor.status = "rejected"
    vendor.reviewed_at = datetime.now(UTC)
    vendor.reviewed_by = reviewer_id
    vendor.rejection_reason = reason
    await db.flush()
    await search_svc.safe_delete_vendor(vendor.id)
    return vendor


async def _index(db: AsyncSession, vendor: Vendor) -> None:
    """Push current vendor state to the search backend.

    Best-effort — failures are logged inside ``safe_index_vendor`` and do not
    propagate so a search-infra hiccup never blocks an approval.
    """
    primary = await db.scalar(
        select(VendorLocation)
        .where(
            VendorLocation.vendor_id == vendor.id,
            VendorLocation.is_primary.is_(True),
            VendorLocation.deleted_at.is_(None),
        )
        .limit(1)
    )
    indexed_loc: search_svc.IndexedLocation | None = None
    if primary is not None:
        indexed_loc = search_svc.IndexedLocation(
            address_line1=primary.address_line1,
            city=primary.city,
            country=primary.country,
            lat=primary.lat,
            lng=primary.lng,
        )
    await search_svc.safe_index_vendor(
        search_svc.IndexedVendor(
            vendor_id=vendor.id,
            name=vendor.name,
            slug=vendor.slug,
            category=vendor.category,
            description=vendor.description,
            primary_location=indexed_loc,
            rating_avg=float(vendor.rating_avg) if vendor.rating_avg is not None else None,
            rating_count=vendor.rating_count,
            min_price_cents=vendor.min_service_price_cents,
            max_price_cents=vendor.max_service_price_cents,
            cover_image_url=vendor.cover_image_url,
        )
    )


async def reindex(db: AsyncSession, vendor_id: UUID) -> None:
    """Re-push a vendor to the search backend. No-op if not approved."""
    vendor = await db.scalar(
        select(Vendor).where(
            Vendor.id == vendor_id,
            Vendor.status == "approved",
            Vendor.deleted_at.is_(None),
        )
    )
    if vendor is None:
        return
    await _index(db, vendor)


async def recompute_price_band(db: AsyncSession, vendor_id: UUID) -> Vendor | None:
    """Refresh vendor.min/max_service_price_cents from active services and reindex."""
    from app.db.models.service import Service  # local to avoid circular import

    stats = (
        await db.execute(
            select(
                func.min(Service.price_amount_cents),
                func.max(Service.price_amount_cents),
            ).where(
                Service.vendor_id == vendor_id,
                Service.is_active.is_(True),
                Service.deleted_at.is_(None),
            )
        )
    ).one()
    vendor = await db.scalar(
        select(Vendor).where(Vendor.id == vendor_id, Vendor.deleted_at.is_(None))
    )
    if vendor is None:
        return None
    vendor.min_service_price_cents = stats[0]
    vendor.max_service_price_cents = stats[1]
    await db.flush()
    if vendor.status == "approved":
        await _index(db, vendor)
    return vendor


async def upsert_document(
    db: AsyncSession,
    vendor: Vendor,
    doc_type: str,
    storage_key: str,
    file_name: str,
    mime_type: str,
    size_bytes: int,
) -> VendorDocument:
    existing = await db.scalar(
        select(VendorDocument).where(
            VendorDocument.vendor_id == vendor.id,
            VendorDocument.doc_type == doc_type,
            VendorDocument.deleted_at.is_(None),
        )
    )
    if existing is not None:
        existing.storage_key = storage_key
        existing.file_name = file_name
        existing.mime_type = mime_type
        existing.size_bytes = size_bytes
        existing.status = "uploaded"
        await db.flush()
        return existing

    doc = VendorDocument(
        vendor_id=vendor.id,
        doc_type=doc_type,
        storage_key=storage_key,
        file_name=file_name,
        mime_type=mime_type,
        size_bytes=size_bytes,
    )
    db.add(doc)
    await db.flush()
    return doc
