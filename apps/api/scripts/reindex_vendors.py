"""Backfill the search index from Postgres.

Usage:
    uv run python scripts/reindex_vendors.py
"""
import asyncio
import sys
from pathlib import Path

# Allow `uv run python scripts/reindex_vendors.py` from the api dir.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import select  # noqa: E402

from app.db.models.vendor import Vendor, VendorLocation  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.services import search as search_svc  # noqa: E402


async def main() -> int:
    backend = search_svc.get_search_backend()
    await backend.ensure_ready()

    async with SessionLocal() as db:
        vendors = list(
            await db.scalars(
                select(Vendor).where(Vendor.status == "approved", Vendor.deleted_at.is_(None))
            )
        )
        for vendor in vendors:
            primary = await db.scalar(
                select(VendorLocation)
                .where(
                    VendorLocation.vendor_id == vendor.id,
                    VendorLocation.is_primary.is_(True),
                    VendorLocation.deleted_at.is_(None),
                )
                .limit(1)
            )
            loc: search_svc.IndexedLocation | None = None
            if primary is not None:
                loc = search_svc.IndexedLocation(
                    address_line1=primary.address_line1,
                    city=primary.city,
                    country=primary.country,
                    lat=primary.lat,
                    lng=primary.lng,
                )
            await backend.index_vendor(
                search_svc.IndexedVendor(
                    vendor_id=vendor.id,
                    name=vendor.name,
                    slug=vendor.slug,
                    category=vendor.category,
                    description=vendor.description,
                    primary_location=loc,
                    rating_avg=(
                        float(vendor.rating_avg)
                        if vendor.rating_avg is not None
                        else None
                    ),
                    rating_count=vendor.rating_count,
                    min_price_cents=vendor.min_service_price_cents,
                    max_price_cents=vendor.max_service_price_cents,
                )
            )
            print(f"indexed {vendor.id} {vendor.name}")

    print(f"done: {len(vendors)} approved vendor(s) indexed")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
