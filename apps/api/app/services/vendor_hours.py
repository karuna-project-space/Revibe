from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.vendor_hours import VendorHours
from app.schemas.vendor_hours import VendorHoursDayIn


async def list_hours(db: AsyncSession, vendor_id: UUID) -> list[VendorHours]:
    return list(
        await db.scalars(
            select(VendorHours)
            .where(VendorHours.vendor_id == vendor_id, VendorHours.deleted_at.is_(None))
            .order_by(VendorHours.day_of_week)
        )
    )


async def replace_hours(
    db: AsyncSession, vendor_id: UUID, days: list[VendorHoursDayIn]
) -> list[VendorHours]:
    """Replace the full 7-day schedule for a vendor in one transaction."""
    await db.execute(delete(VendorHours).where(VendorHours.vendor_id == vendor_id))
    rows = [
        VendorHours(
            vendor_id=vendor_id,
            day_of_week=d.day_of_week,
            is_closed=d.is_closed,
            open_time=None if d.is_closed else d.open_time,
            close_time=None if d.is_closed else d.close_time,
        )
        for d in days
    ]
    db.add_all(rows)
    await db.flush()
    return sorted(rows, key=lambda r: r.day_of_week)
