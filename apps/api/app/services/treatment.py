"""Treatment packages — prepaid courses of one service, redeemed per booking.

Redemption hooks into booking creation/cancel in app/services/booking.py.
All datetimes are UTC.
"""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.service import Service
from app.db.models.treatment import (
    CustomerTreatmentPackage,
    VendorTreatmentPackage,
)


class TreatmentError(Exception):
    pass


class PackageNotFound(TreatmentError):
    pass


class ServiceMismatch(TreatmentError):
    pass


class NoSessionsAvailable(TreatmentError):
    pass


# ---- Offerings (vendor) -------------------------------------------------


async def list_packages(
    db: AsyncSession,
    vendor_id: UUID,
    *,
    service_id: UUID | None = None,
    active_only: bool = False,
) -> list[VendorTreatmentPackage]:
    stmt = select(VendorTreatmentPackage).where(
        VendorTreatmentPackage.vendor_id == vendor_id,
        VendorTreatmentPackage.deleted_at.is_(None),
    )
    if service_id is not None:
        stmt = stmt.where(VendorTreatmentPackage.service_id == service_id)
    if active_only:
        stmt = stmt.where(VendorTreatmentPackage.is_active.is_(True))
    stmt = stmt.order_by(VendorTreatmentPackage.created_at)
    return list(await db.scalars(stmt))


async def get_package_for_vendor(
    db: AsyncSession, vendor_id: UUID, package_id: UUID
) -> VendorTreatmentPackage | None:
    return await db.scalar(
        select(VendorTreatmentPackage).where(
            VendorTreatmentPackage.id == package_id,
            VendorTreatmentPackage.vendor_id == vendor_id,
            VendorTreatmentPackage.deleted_at.is_(None),
        )
    )


async def create_package(
    db: AsyncSession, *, vendor_id: UUID, payload
) -> VendorTreatmentPackage:
    # The service must belong to the vendor.
    service = await db.scalar(
        select(Service).where(
            Service.id == payload.service_id,
            Service.vendor_id == vendor_id,
            Service.deleted_at.is_(None),
        )
    )
    if service is None:
        raise ServiceMismatch("Service not found for this vendor")
    p = VendorTreatmentPackage(
        vendor_id=vendor_id,
        service_id=payload.service_id,
        name=payload.name,
        description=payload.description,
        session_count=payload.session_count,
        price_amount_cents=payload.price_amount_cents,
        price_currency=payload.price_currency,
        validity_days=payload.validity_days,
        is_active=payload.is_active,
    )
    db.add(p)
    await db.flush()
    return p


async def update_package(
    db: AsyncSession, *, package: VendorTreatmentPackage, payload
) -> VendorTreatmentPackage:
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(package, field, value)
    await db.flush()
    return package


async def delete_package(
    db: AsyncSession, *, package: VendorTreatmentPackage
) -> None:
    package.deleted_at = datetime.now(UTC)
    package.is_active = False
    await db.flush()


# ---- Purchased courses (customer) ---------------------------------------


async def purchase_package(
    db: AsyncSession, *, customer_id: UUID, package: VendorTreatmentPackage
) -> CustomerTreatmentPackage:
    now = datetime.now(UTC)
    cp = CustomerTreatmentPackage(
        customer_id=customer_id,
        vendor_id=package.vendor_id,
        package_id=package.id,
        service_id=package.service_id,
        sessions_total=package.session_count,
        sessions_remaining=package.session_count,
        purchased_at=now,
        expires_at=now + timedelta(days=package.validity_days),
        status="active",
    )
    db.add(cp)
    await db.flush()
    return cp


async def list_customer_packages(
    db: AsyncSession,
    customer_id: UUID,
    *,
    vendor_id: UUID | None = None,
    service_id: UUID | None = None,
    active_only: bool = False,
) -> list[CustomerTreatmentPackage]:
    stmt = select(CustomerTreatmentPackage).where(
        CustomerTreatmentPackage.customer_id == customer_id,
        CustomerTreatmentPackage.deleted_at.is_(None),
    )
    if vendor_id is not None:
        stmt = stmt.where(CustomerTreatmentPackage.vendor_id == vendor_id)
    if service_id is not None:
        stmt = stmt.where(CustomerTreatmentPackage.service_id == service_id)
    if active_only:
        stmt = stmt.where(
            CustomerTreatmentPackage.status == "active",
            CustomerTreatmentPackage.sessions_remaining > 0,
            CustomerTreatmentPackage.expires_at > datetime.now(UTC),
        )
    stmt = stmt.order_by(CustomerTreatmentPackage.expires_at)
    return list(await db.scalars(stmt))


def _refresh_status(cp: CustomerTreatmentPackage) -> None:
    now = datetime.now(UTC)
    if cp.expires_at <= now:
        cp.status = "expired"
    elif cp.sessions_remaining <= 0:
        cp.status = "depleted"
    else:
        cp.status = "active"


# ---- Redemption (called from booking creation/cancel) -------------------


async def find_usable_wallet(
    db: AsyncSession,
    *,
    customer_id: UUID,
    vendor_id: UUID,
    service_id: UUID,
    preferred_id: UUID | None = None,
) -> CustomerTreatmentPackage | None:
    """A customer's active course for this exact service, soonest to expire."""
    wallets = await list_customer_packages(
        db,
        customer_id,
        vendor_id=vendor_id,
        service_id=service_id,
        active_only=True,
    )
    if not wallets:
        return None
    if preferred_id is not None:
        for w in wallets:
            if w.id == preferred_id:
                return w
        return None
    return wallets[0]


async def redeem_session(
    db: AsyncSession, *, wallet: CustomerTreatmentPackage
) -> None:
    if wallet.sessions_remaining <= 0:
        raise NoSessionsAvailable("No sessions left on this course")
    wallet.sessions_remaining -= 1
    _refresh_status(wallet)
    await db.flush()


async def restore_session(
    db: AsyncSession, *, wallet_id: UUID
) -> None:
    wallet = await db.scalar(
        select(CustomerTreatmentPackage).where(
            CustomerTreatmentPackage.id == wallet_id
        )
    )
    if wallet is not None:
        wallet.sessions_remaining += 1
        _refresh_status(wallet)
        await db.flush()
