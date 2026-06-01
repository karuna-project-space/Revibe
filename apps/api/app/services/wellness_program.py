"""Wellness Programs — multi-service bundles.

Buying a program creates a CustomerWellnessProgram plus one
CustomerWellnessProgramCredit per service in the program (total = remaining =
the quantity from the offering's items). Booking a service that the program
covers redeems one credit from the matching pool; cancelling restores it.

Redemption hooks into app/services/booking.py via
``wellness_program_credit_id`` on the booking, parallel to how
``treatment_package_id`` works.
"""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.service import Service
from app.db.models.wellness_program import (
    CustomerWellnessProgram,
    CustomerWellnessProgramCredit,
    VendorWellnessProgram,
    VendorWellnessProgramItem,
)


class WellnessError(Exception):
    pass


class ProgramNotFound(WellnessError):
    pass


class ServiceMismatch(WellnessError):
    pass


class NoSessionsAvailable(WellnessError):
    pass


# ---- Offerings (vendor) -------------------------------------------------


async def list_programs(
    db: AsyncSession, vendor_id: UUID, *, active_only: bool = False
) -> list[VendorWellnessProgram]:
    stmt = select(VendorWellnessProgram).where(
        VendorWellnessProgram.vendor_id == vendor_id,
        VendorWellnessProgram.deleted_at.is_(None),
    )
    if active_only:
        stmt = stmt.where(VendorWellnessProgram.is_active.is_(True))
    stmt = stmt.order_by(VendorWellnessProgram.created_at)
    return list(await db.scalars(stmt))


async def get_program_for_vendor(
    db: AsyncSession, vendor_id: UUID, program_id: UUID
) -> VendorWellnessProgram | None:
    return await db.scalar(
        select(VendorWellnessProgram).where(
            VendorWellnessProgram.id == program_id,
            VendorWellnessProgram.vendor_id == vendor_id,
            VendorWellnessProgram.deleted_at.is_(None),
        )
    )


async def list_items(
    db: AsyncSession, program_id: UUID
) -> list[VendorWellnessProgramItem]:
    return list(
        await db.scalars(
            select(VendorWellnessProgramItem)
            .where(VendorWellnessProgramItem.program_id == program_id)
            .order_by(
                VendorWellnessProgramItem.position,
                VendorWellnessProgramItem.created_at,
            )
        )
    )


async def items_by_program(
    db: AsyncSession, program_ids: list[UUID]
) -> dict[UUID, list[VendorWellnessProgramItem]]:
    if not program_ids:
        return {}
    rows = list(
        await db.scalars(
            select(VendorWellnessProgramItem).where(
                VendorWellnessProgramItem.program_id.in_(program_ids)
            )
        )
    )
    out: dict[UUID, list[VendorWellnessProgramItem]] = {
        pid: [] for pid in program_ids
    }
    for r in rows:
        out.setdefault(r.program_id, []).append(r)
    for lst in out.values():
        lst.sort(key=lambda r: (r.position, r.created_at))
    return out


async def create_program(
    db: AsyncSession, *, vendor_id: UUID, payload
) -> VendorWellnessProgram:
    p = VendorWellnessProgram(
        vendor_id=vendor_id,
        name=payload.name,
        description=payload.description,
        price_amount_cents=payload.price_amount_cents,
        price_currency=payload.price_currency,
        validity_days=payload.validity_days,
        is_active=payload.is_active,
    )
    db.add(p)
    await db.flush()
    return p


async def update_program(
    db: AsyncSession, *, program: VendorWellnessProgram, payload
) -> VendorWellnessProgram:
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(program, field, value)
    await db.flush()
    return program


async def delete_program(
    db: AsyncSession, *, program: VendorWellnessProgram
) -> None:
    program.deleted_at = datetime.now(UTC)
    program.is_active = False
    await db.flush()


async def replace_items(
    db: AsyncSession,
    *,
    program: VendorWellnessProgram,
    items,
) -> list[VendorWellnessProgramItem]:
    """Replace the full item set on a program.

    Validates each item's service belongs to the same vendor as the program.
    Note: items reference services by FK, so deleting items leaves customer
    credit pools intact (the credit's own service_id snapshot is what's used
    at booking time).
    """
    if items:
        service_ids = [it.service_id for it in items]
        services = list(
            await db.scalars(
                select(Service).where(
                    Service.id.in_(service_ids),
                    Service.vendor_id == program.vendor_id,
                    Service.deleted_at.is_(None),
                )
            )
        )
        found = {s.id for s in services}
        for it in items:
            if it.service_id not in found:
                raise ServiceMismatch(
                    f"Service {it.service_id} not found for this vendor"
                )

    existing = await list_items(db, program.id)
    for r in existing:
        await db.delete(r)
    await db.flush()

    rows: list[VendorWellnessProgramItem] = []
    seen: set[UUID] = set()
    for idx, it in enumerate(items):
        if it.service_id in seen:
            continue  # dedupe — UNIQUE(program_id, service_id) enforces it too
        seen.add(it.service_id)
        rows.append(
            VendorWellnessProgramItem(
                program_id=program.id,
                service_id=it.service_id,
                quantity=it.quantity,
                position=idx,
            )
        )
    db.add_all(rows)
    await db.flush()
    return rows


# ---- Customer-side: purchase + credit pools -----------------------------


async def purchase_program(
    db: AsyncSession,
    *,
    customer_id: UUID,
    program: VendorWellnessProgram,
) -> tuple[CustomerWellnessProgram, list[CustomerWellnessProgramCredit]]:
    items = await list_items(db, program.id)
    if not items:
        raise NoSessionsAvailable(
            "This program has no items — nothing to purchase"
        )

    now = datetime.now(UTC)
    cp = CustomerWellnessProgram(
        customer_id=customer_id,
        vendor_id=program.vendor_id,
        program_id=program.id,
        purchased_at=now,
        expires_at=now + timedelta(days=program.validity_days),
        status="active",
    )
    db.add(cp)
    await db.flush()

    credits = [
        CustomerWellnessProgramCredit(
            customer_program_id=cp.id,
            service_id=it.service_id,
            total=it.quantity,
            remaining=it.quantity,
        )
        for it in items
    ]
    db.add_all(credits)
    await db.flush()
    return cp, credits


async def list_customer_programs(
    db: AsyncSession,
    customer_id: UUID,
    *,
    vendor_id: UUID | None = None,
    active_only: bool = False,
) -> list[CustomerWellnessProgram]:
    stmt = select(CustomerWellnessProgram).where(
        CustomerWellnessProgram.customer_id == customer_id,
        CustomerWellnessProgram.deleted_at.is_(None),
    )
    if vendor_id is not None:
        stmt = stmt.where(CustomerWellnessProgram.vendor_id == vendor_id)
    if active_only:
        stmt = stmt.where(
            CustomerWellnessProgram.status == "active",
            CustomerWellnessProgram.expires_at > datetime.now(UTC),
        )
    stmt = stmt.order_by(CustomerWellnessProgram.expires_at)
    return list(await db.scalars(stmt))


async def credits_for_program(
    db: AsyncSession, customer_program_id: UUID
) -> list[CustomerWellnessProgramCredit]:
    return list(
        await db.scalars(
            select(CustomerWellnessProgramCredit).where(
                CustomerWellnessProgramCredit.customer_program_id
                == customer_program_id
            )
        )
    )


async def credits_by_customer_program(
    db: AsyncSession, customer_program_ids: list[UUID]
) -> dict[UUID, list[CustomerWellnessProgramCredit]]:
    if not customer_program_ids:
        return {}
    rows = list(
        await db.scalars(
            select(CustomerWellnessProgramCredit).where(
                CustomerWellnessProgramCredit.customer_program_id.in_(
                    customer_program_ids
                )
            )
        )
    )
    out: dict[UUID, list[CustomerWellnessProgramCredit]] = {
        cpid: [] for cpid in customer_program_ids
    }
    for r in rows:
        out.setdefault(r.customer_program_id, []).append(r)
    return out


# ---- Redemption (called from booking creation/cancel) -------------------


def _refresh_program_status(cp: CustomerWellnessProgram, total_remaining: int) -> None:
    now = datetime.now(UTC)
    if cp.expires_at <= now:
        cp.status = "expired"
    elif total_remaining <= 0:
        cp.status = "depleted"
    else:
        cp.status = "active"


async def find_usable_credit(
    db: AsyncSession,
    *,
    customer_id: UUID,
    vendor_id: UUID,
    service_id: UUID,
) -> CustomerWellnessProgramCredit | None:
    """Find an active credit pool for this customer's program at this vendor
    covering the given service. Soonest-to-expire wins."""
    now = datetime.now(UTC)
    rows = list(
        await db.scalars(
            select(CustomerWellnessProgramCredit)
            .join(
                CustomerWellnessProgram,
                CustomerWellnessProgram.id
                == CustomerWellnessProgramCredit.customer_program_id,
            )
            .where(
                CustomerWellnessProgram.customer_id == customer_id,
                CustomerWellnessProgram.vendor_id == vendor_id,
                CustomerWellnessProgram.status == "active",
                CustomerWellnessProgram.expires_at > now,
                CustomerWellnessProgram.deleted_at.is_(None),
                CustomerWellnessProgramCredit.service_id == service_id,
                CustomerWellnessProgramCredit.remaining > 0,
            )
            .order_by(CustomerWellnessProgram.expires_at)
        )
    )
    return rows[0] if rows else None


async def redeem_credit(
    db: AsyncSession, *, credit: CustomerWellnessProgramCredit
) -> None:
    if credit.remaining <= 0:
        raise NoSessionsAvailable("No sessions left in this credit pool")
    credit.remaining -= 1
    # Refresh the parent program's status based on the new total.
    parent = await db.scalar(
        select(CustomerWellnessProgram).where(
            CustomerWellnessProgram.id == credit.customer_program_id
        )
    )
    if parent is not None:
        all_credits = await credits_for_program(db, parent.id)
        total_remaining = sum(c.remaining for c in all_credits)
        _refresh_program_status(parent, total_remaining)
    await db.flush()


async def restore_credit(
    db: AsyncSession, *, credit_id: UUID
) -> None:
    credit = await db.scalar(
        select(CustomerWellnessProgramCredit).where(
            CustomerWellnessProgramCredit.id == credit_id
        )
    )
    if credit is None:
        return
    credit.remaining += 1
    parent = await db.scalar(
        select(CustomerWellnessProgram).where(
            CustomerWellnessProgram.id == credit.customer_program_id
        )
    )
    if parent is not None:
        all_credits = await credits_for_program(db, parent.id)
        total_remaining = sum(c.remaining for c in all_credits)
        _refresh_program_status(parent, total_remaining)
    await db.flush()
