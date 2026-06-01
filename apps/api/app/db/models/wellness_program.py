"""Wellness Programs — multi-service bundles sold as a single offering.

A program (e.g. "Detox Reset") bundles N different services at a fixed price.
Buying it gives the customer a separate credit pool per included service —
booking a covered service redeems one credit from the matching pool.

Distinct from treatment packages (one service × N sessions): a program covers
many services in defined quantities.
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
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class VendorWellnessProgram(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """The offering — name, price, validity. Items live in a child table."""

    __tablename__ = "vendor_wellness_programs"
    __table_args__ = (
        CheckConstraint(
            "price_amount_cents > 0", name="ck_wellness_program_price"
        ),
        CheckConstraint(
            "validity_days > 0", name="ck_wellness_program_validity"
        ),
    )

    vendor_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    price_amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    price_currency: Mapped[str] = mapped_column(
        String(3), nullable=False, default="USD"
    )
    validity_days: Mapped[int] = mapped_column(
        Integer, nullable=False, default=60
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )


class VendorWellnessProgramItem(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """One service line in a program: 'N sessions of service X'."""

    __tablename__ = "vendor_wellness_program_items"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_wellness_item_qty"),
        UniqueConstraint(
            "program_id", "service_id", name="uq_wellness_item_program_service"
        ),
    )

    program_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_wellness_programs.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    service_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("services.id", ondelete="CASCADE"),
        nullable=False,
    )
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    position: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )


class CustomerWellnessProgram(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A program a customer has purchased. Credits per service live as children."""

    __tablename__ = "customer_wellness_programs"
    __table_args__ = (
        CheckConstraint(
            "status IN ('active', 'expired', 'depleted')",
            name="ck_customer_wellness_program_status",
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
    program_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_wellness_programs.id", ondelete="RESTRICT"),
        nullable=False,
    )
    purchased_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="active", server_default="active"
    )


class CustomerWellnessProgramCredit(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Per-service credit pool inside a purchased program.

    Booking a covered service redeems one credit from the matching pool;
    cancelling restores it. Pools are independent — using one massage doesn't
    affect the colonic pool.
    """

    __tablename__ = "customer_wellness_program_credits"
    __table_args__ = (
        CheckConstraint("remaining >= 0", name="ck_wellness_credit_remaining"),
        UniqueConstraint(
            "customer_program_id",
            "service_id",
            name="uq_wellness_credit_program_service",
        ),
    )

    customer_program_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("customer_wellness_programs.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    # Denormalised so booking redemption can match a wallet to the service
    # being booked without joining back to the program / items tables.
    service_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("services.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    total: Mapped[int] = mapped_column(Integer, nullable=False)
    remaining: Mapped[int] = mapped_column(Integer, nullable=False)
