from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.platform_settings import PlatformSettings


async def get_settings(db: AsyncSession) -> PlatformSettings:
    """Return the platform-settings row, creating it with defaults if missing.

    Treated as a singleton — there is never more than one row.
    """
    row = await db.scalar(select(PlatformSettings).limit(1))
    if row is not None:
        return row
    row = PlatformSettings()
    db.add(row)
    await db.flush()
    return row


async def update_settings(
    db: AsyncSession,
    *,
    free_cancellation_hours: int | None = None,
    late_cancellation_fee_cents: int | None = None,
    late_cancellation_fee_currency: str | None = None,
) -> PlatformSettings:
    row = await get_settings(db)
    if free_cancellation_hours is not None:
        row.free_cancellation_hours = free_cancellation_hours
    if late_cancellation_fee_cents is not None:
        row.late_cancellation_fee_cents = late_cancellation_fee_cents
    if late_cancellation_fee_currency is not None:
        row.late_cancellation_fee_currency = late_cancellation_fee_currency.upper()
    await db.flush()
    return row
