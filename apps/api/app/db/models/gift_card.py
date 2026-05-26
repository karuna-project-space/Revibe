from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class GiftCardOffering(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A vendor's gift-card sales config. One row per vendor maximum."""

    __tablename__ = "gift_card_offerings"
    __table_args__ = (
        UniqueConstraint("vendor_id", name="uq_gift_card_offerings_vendor"),
        CheckConstraint(
            "validity_days BETWEEN 1 AND 1825", name="ck_offering_validity_days"
        ),
    )

    vendor_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="CASCADE"),
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    denominations_cents: Mapped[list[int]] = mapped_column(
        JSONB, nullable=False, default=list
    )
    allow_custom_amount: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    min_amount_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_amount_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    validity_days: Mapped[int] = mapped_column(
        Integer, nullable=False, default=365, server_default="365"
    )
    currency: Mapped[str] = mapped_column(
        String(3), nullable=False, default="USD", server_default="USD"
    )


class GiftCard(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A purchased gift card. ``code`` is the redemption secret."""

    __tablename__ = "gift_cards"
    __table_args__ = (
        UniqueConstraint("code", name="uq_gift_cards_code"),
        CheckConstraint("initial_amount_cents > 0", name="ck_gift_cards_initial_pos"),
        CheckConstraint(
            "current_balance_cents >= 0 AND current_balance_cents <= initial_amount_cents",
            name="ck_gift_cards_balance_range",
        ),
        Index("ix_gift_cards_vendor", "vendor_id"),
        Index("ix_gift_cards_purchaser", "purchaser_user_id"),
    )

    vendor_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="RESTRICT"),
        nullable=False,
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    purchaser_user_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    recipient_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    recipient_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    initial_amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    current_balance_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="USD")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    purchased_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )


class GiftCardRedemption(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A single deduction against a gift card, tied to a booking."""

    __tablename__ = "gift_card_redemptions"
    __table_args__ = (
        UniqueConstraint("booking_id", name="uq_gift_card_redemptions_booking"),
    )

    gift_card_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("gift_cards.id", ondelete="RESTRICT"),
        nullable=False,
    )
    booking_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("bookings.id", ondelete="CASCADE"),
        nullable=False,
    )
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
