"""Treatment packages for dermatology / skin-care (booking-flow) vendors.

A treatment package is a prepaid course of N sessions of ONE specific service
(e.g. "6× Laser Therapy"). A customer buys it once, then redeems a session each
time they book that service — the booking is fully covered (total 0) and a
session is decremented from their wallet. Cancelling a package-paid booking
restores the session.
"""

from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class VendorTreatmentPackage(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A vendor's prepaid course offering for one treatment service."""

    __tablename__ = "vendor_treatment_packages"
    __table_args__ = (
        CheckConstraint("session_count > 0", name="ck_treatment_pkg_sessions"),
        CheckConstraint(
            "price_amount_cents > 0", name="ck_treatment_pkg_price"
        ),
        CheckConstraint("validity_days > 0", name="ck_treatment_pkg_validity"),
    )

    vendor_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    # The treatment this course covers. Soft-deleting the service shouldn't
    # nuke purchased courses, so keep the link but allow it to dangle.
    service_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("services.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    session_count: Mapped[int] = mapped_column(Integer, nullable=False)
    price_amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    price_currency: Mapped[str] = mapped_column(
        String(3), nullable=False, default="USD"
    )
    validity_days: Mapped[int] = mapped_column(
        Integer, nullable=False, default=180
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )


class CustomerTreatmentPackage(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A purchased course — the session wallet a customer redeems from."""

    __tablename__ = "customer_treatment_packages"
    __table_args__ = (
        CheckConstraint(
            "status IN ('active', 'expired', 'depleted')",
            name="ck_customer_treatment_pkg_status",
        ),
        CheckConstraint(
            "sessions_remaining >= 0",
            name="ck_customer_treatment_pkg_remaining",
        ),
    )

    customer_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    vendor_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    package_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_treatment_packages.id", ondelete="RESTRICT"),
        nullable=False,
    )
    # Denormalised so we can match a wallet to a service being booked without
    # joining back to the offering (which may be soft-deleted).
    service_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("services.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    sessions_total: Mapped[int] = mapped_column(Integer, nullable=False)
    sessions_remaining: Mapped[int] = mapped_column(Integer, nullable=False)
    purchased_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="active", server_default="active"
    )
