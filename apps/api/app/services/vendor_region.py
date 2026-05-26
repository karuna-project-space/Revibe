"""Operating-region management for vendors.

A region pairs a country with the currency the vendor prices in there. The
``COUNTRY_DEFAULT_CURRENCY`` table mirrors the web/mobile region catalog so the
backend rejects unknown countries and defaults the currency when not provided.
"""

from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.vendor_region import VendorRegion


COUNTRY_DEFAULT_CURRENCY: dict[str, str] = {
    "US": "USD",
    "CA": "CAD",
    "GB": "GBP",
    "IN": "INR",
    "AE": "AED",
    "SG": "SGD",
    "AU": "AUD",
    "DE": "EUR",
    "FR": "EUR",
    "ES": "EUR",
    "IT": "EUR",
    "NL": "EUR",
    "JP": "JPY",
    "MX": "MXN",
    "BR": "BRL",
}


class RegionError(Exception):
    pass


class UnknownCountry(RegionError):
    pass


class RegionExists(RegionError):
    pass


class CannotRemoveLastRegion(RegionError):
    pass


def normalize(country: str) -> str:
    c = (country or "").strip().upper()
    if c not in COUNTRY_DEFAULT_CURRENCY:
        raise UnknownCountry(f"Country '{country}' is not in the supported list")
    return c


async def list_for_vendor(
    db: AsyncSession, vendor_id: UUID
) -> list[VendorRegion]:
    return list(
        await db.scalars(
            select(VendorRegion)
            .where(
                VendorRegion.vendor_id == vendor_id,
                VendorRegion.deleted_at.is_(None),
            )
            .order_by(
                VendorRegion.is_primary.desc(),
                VendorRegion.created_at,
            )
        )
    )


async def add_region(
    db: AsyncSession,
    *,
    vendor_id: UUID,
    country: str,
    currency: str | None = None,
    is_primary: bool = False,
) -> VendorRegion:
    country = normalize(country)
    chosen_currency = (
        (currency or COUNTRY_DEFAULT_CURRENCY[country]).strip().upper()
    )

    existing = await db.scalar(
        select(VendorRegion).where(
            VendorRegion.vendor_id == vendor_id,
            VendorRegion.country == country,
            VendorRegion.deleted_at.is_(None),
        )
    )
    if existing is not None:
        raise RegionExists(f"Already operating in {country}")

    # If no primary yet, the first region becomes primary regardless of caller.
    have_any = await db.scalar(
        select(VendorRegion.id).where(
            VendorRegion.vendor_id == vendor_id,
            VendorRegion.deleted_at.is_(None),
        )
    )
    if not have_any:
        is_primary = True
    elif is_primary:
        # Demote whatever's currently primary.
        await db.execute(
            update(VendorRegion)
            .where(
                VendorRegion.vendor_id == vendor_id,
                VendorRegion.is_primary.is_(True),
            )
            .values(is_primary=False)
        )

    region = VendorRegion(
        vendor_id=vendor_id,
        country=country,
        currency=chosen_currency,
        is_primary=is_primary,
    )
    db.add(region)
    await db.flush()
    return region


async def remove_region(
    db: AsyncSession, *, vendor_id: UUID, region_id: UUID
) -> None:
    rows = await list_for_vendor(db, vendor_id)
    if len(rows) <= 1:
        raise CannotRemoveLastRegion(
            "A vendor must keep at least one operating region"
        )
    target = next((r for r in rows if r.id == region_id), None)
    if target is None:
        return
    await db.delete(target)
    await db.flush()
    # If we removed the primary, promote the oldest survivor.
    survivors = await list_for_vendor(db, vendor_id)
    if survivors and not any(r.is_primary for r in survivors):
        survivors[0].is_primary = True
        await db.flush()


async def set_primary(
    db: AsyncSession, *, vendor_id: UUID, region_id: UUID
) -> VendorRegion:
    await db.execute(
        update(VendorRegion)
        .where(
            VendorRegion.vendor_id == vendor_id,
            VendorRegion.is_primary.is_(True),
        )
        .values(is_primary=False)
    )
    target = await db.scalar(
        select(VendorRegion).where(
            VendorRegion.id == region_id,
            VendorRegion.vendor_id == vendor_id,
            VendorRegion.deleted_at.is_(None),
        )
    )
    if target is None:
        raise RegionError("Region not found")
    target.is_primary = True
    await db.flush()
    return target
