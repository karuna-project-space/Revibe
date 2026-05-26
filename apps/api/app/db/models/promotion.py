from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Promotion(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A vendor-published offer.

    ``code`` is optional. When NULL the promotion is **public / auto-applied** —
    eligible customers get it without typing anything. When set, the customer
    must enter the code at booking time.
    """

    __tablename__ = "promotions"
    __table_args__ = (
        # A vendor cannot reuse a code for two active promos.
        UniqueConstraint("vendor_id", "code", name="uq_promotions_vendor_code"),
        CheckConstraint(
            "discount_type IN ('percent', 'fixed')",
            name="ck_promotions_discount_type",
        ),
        CheckConstraint(
            "discount_value > 0", name="ck_promotions_discount_positive"
        ),
        CheckConstraint(
            "(discount_type <> 'percent') OR (discount_value <= 100)",
            name="ck_promotions_percent_max_100",
        ),
        CheckConstraint("starts_at < ends_at", name="ck_promotions_window"),
        Index(
            "ix_promotions_vendor_active",
            "vendor_id",
            "status",
            "starts_at",
            "ends_at",
        ),
    )

    vendor_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="CASCADE"),
        nullable=False,
    )
    code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    # 'percent' (0–100) or 'fixed' (cents)
    discount_type: Mapped[str] = mapped_column(String(16), nullable=False)
    discount_value: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False)
    # ISO-4217. For percent promos it's still set so the UI can show the
    # discount band in the vendor's region; for fixed promos it's the
    # currency of ``discount_value``.
    currency: Mapped[str] = mapped_column(
        String(3), nullable=False, default="USD", server_default="USD"
    )

    # Optional service restriction; NULL = any service from this vendor
    service_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("services.id", ondelete="SET NULL"),
        nullable=True,
    )

    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    max_redemptions: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_per_user: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default="1"
    )

    # active | paused. (expired is computed from ends_at < now()).
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="active", server_default="active"
    )


class PromotionRedemption(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Single redemption of a promotion. One row per booking that used it."""

    __tablename__ = "promotion_redemptions"
    __table_args__ = (
        UniqueConstraint("booking_id", name="uq_promotion_redemptions_booking"),
        Index("ix_promotion_redemptions_promo", "promotion_id", "customer_id"),
    )

    promotion_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("promotions.id", ondelete="CASCADE"),
        nullable=False,
    )
    customer_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    booking_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("bookings.id", ondelete="CASCADE"),
        nullable=False,
    )
    amount_discounted_cents: Mapped[int] = mapped_column(Integer, nullable=False)
