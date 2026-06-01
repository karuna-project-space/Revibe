"""Staff + credentials + amenities service layer."""

from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.staff import (
    VendorAmenity,
    VendorStaff,
    VendorStaffCredential,
)
from app.services.amenity import is_known_key


class StaffError(Exception):
    pass


class StaffNotFound(StaffError):
    pass


class AmenityKeyUnknown(StaffError):
    pass


# ---- Staff CRUD ---------------------------------------------------------


async def list_staff(
    db: AsyncSession, vendor_id: UUID, *, active_only: bool = False
) -> list[VendorStaff]:
    stmt = select(VendorStaff).where(
        VendorStaff.vendor_id == vendor_id,
        VendorStaff.deleted_at.is_(None),
    )
    if active_only:
        stmt = stmt.where(VendorStaff.is_active.is_(True))
    stmt = stmt.order_by(VendorStaff.display_order, VendorStaff.created_at)
    return list(await db.scalars(stmt))


async def get_staff_for_vendor(
    db: AsyncSession, vendor_id: UUID, staff_id: UUID
) -> VendorStaff | None:
    return await db.scalar(
        select(VendorStaff).where(
            VendorStaff.id == staff_id,
            VendorStaff.vendor_id == vendor_id,
            VendorStaff.deleted_at.is_(None),
        )
    )


async def create_staff(
    db: AsyncSession, *, vendor_id: UUID, payload
) -> VendorStaff:
    staff = VendorStaff(
        vendor_id=vendor_id,
        name=payload.name,
        title=payload.title,
        bio=payload.bio,
        photo_url=payload.photo_url,
        years_experience=payload.years_experience,
        languages=payload.languages,
        display_order=payload.display_order,
        is_active=payload.is_active,
    )
    db.add(staff)
    await db.flush()
    return staff


async def update_staff(
    db: AsyncSession, *, staff: VendorStaff, payload
) -> VendorStaff:
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(staff, field, value)
    await db.flush()
    return staff


async def delete_staff(db: AsyncSession, *, staff: VendorStaff) -> None:
    # Hard delete cascades the credentials (FK ondelete=CASCADE). Use this
    # over soft delete because public surfaces show staff cards and there's
    # no reason to keep zombie rows around.
    await db.delete(staff)
    await db.flush()


# ---- Credentials --------------------------------------------------------


async def list_credentials(
    db: AsyncSession, staff_id: UUID
) -> list[VendorStaffCredential]:
    return list(
        await db.scalars(
            select(VendorStaffCredential)
            .where(
                VendorStaffCredential.staff_id == staff_id,
                VendorStaffCredential.deleted_at.is_(None),
            )
            .order_by(
                VendorStaffCredential.issued_at.desc().nullslast(),
                VendorStaffCredential.created_at,
            )
        )
    )


async def credentials_by_staff(
    db: AsyncSession, staff_ids: list[UUID]
) -> dict[UUID, list[VendorStaffCredential]]:
    if not staff_ids:
        return {}
    rows = list(
        await db.scalars(
            select(VendorStaffCredential).where(
                VendorStaffCredential.staff_id.in_(staff_ids),
                VendorStaffCredential.deleted_at.is_(None),
            )
        )
    )
    out: dict[UUID, list[VendorStaffCredential]] = {sid: [] for sid in staff_ids}
    for r in rows:
        out.setdefault(r.staff_id, []).append(r)
    return out


async def add_credential(
    db: AsyncSession, *, staff: VendorStaff, payload
) -> VendorStaffCredential:
    c = VendorStaffCredential(
        staff_id=staff.id,
        name=payload.name,
        issuer=payload.issuer,
        issued_at=payload.issued_at,
        expires_at=payload.expires_at,
        proof_url=payload.proof_url,
    )
    db.add(c)
    await db.flush()
    return c


async def delete_credential(
    db: AsyncSession, *, credential: VendorStaffCredential
) -> None:
    await db.delete(credential)
    await db.flush()


# ---- Amenities ----------------------------------------------------------


async def list_amenities(
    db: AsyncSession, vendor_id: UUID
) -> list[VendorAmenity]:
    return list(
        await db.scalars(
            select(VendorAmenity)
            .where(
                VendorAmenity.vendor_id == vendor_id,
                VendorAmenity.deleted_at.is_(None),
            )
            .order_by(VendorAmenity.created_at)
        )
    )


async def replace_amenities(
    db: AsyncSession, *, vendor_id: UUID, items
) -> list[VendorAmenity]:
    """Replace the full amenity set with `items`.

    Validates each item: known catalog keys pass; unknown keys must carry
    a non-empty `custom_label` (the merchant chose "Other").
    """
    for item in items:
        if not is_known_key(item.amenity_key) and not (item.custom_label or "").strip():
            raise AmenityKeyUnknown(
                f"Unknown amenity '{item.amenity_key}' must include a custom_label"
            )

    await db.execute(
        delete(VendorAmenity).where(VendorAmenity.vendor_id == vendor_id)
    )
    seen: set[str] = set()
    rows: list[VendorAmenity] = []
    for item in items:
        if item.amenity_key in seen:
            continue  # silently de-dupe; merchant doesn't need to care
        seen.add(item.amenity_key)
        rows.append(
            VendorAmenity(
                vendor_id=vendor_id,
                amenity_key=item.amenity_key,
                custom_label=item.custom_label,
            )
        )
    db.add_all(rows)
    await db.flush()
    return rows
