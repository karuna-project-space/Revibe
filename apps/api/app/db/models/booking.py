from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Booking(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "bookings"
    __table_args__ = (
        Index("ix_bookings_vendor_window", "vendor_id", "starts_at", "ends_at"),
        Index("ix_bookings_customer_starts", "customer_id", "starts_at"),
    )

    customer_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    vendor_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="RESTRICT"),
        nullable=False,
    )
    location_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_locations.id", ondelete="SET NULL"),
        nullable=True,
    )
    service_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("services.id", ondelete="RESTRICT"),
        nullable=False,
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default="confirmed", server_default="confirmed", nullable=False
    )
    total_amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="USD")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    # ``total_amount_cents`` is the FINAL amount (after discount). Subtotal
    # records what the service alone cost at the time of booking, so the
    # ledger stays accurate even if the underlying service price changes later.
    subtotal_amount_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    discount_amount_cents: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    promotion_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("promotions.id", ondelete="SET NULL"),
        nullable=True,
    )

    # Gift-card portion. ``total_amount_cents`` remains the post-promo total
    # (what the booking is "worth"); the customer's out-of-pocket payable is
    # ``total_amount_cents - gift_card_redeemed_cents``.
    gift_card_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("gift_cards.id", ondelete="SET NULL"),
        nullable=True,
    )
    gift_card_redeemed_cents: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )

    # Late-cancellation fees inherited from this customer's previous late
    # cancellations and added to this booking's total. Kept separate from
    # ``total_amount_cents`` so the price band shown on the booking confirm
    # screen lines up with the service price + promo logic, with the late
    # fee surfaced as its own line item.
    late_fee_amount_cents: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )

    # Cancellation metadata. ``cancelled_by`` is one of: customer | vendor | admin.
    cancelled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    cancelled_by: Mapped[str | None] = mapped_column(String(16), nullable=True)
    cancellation_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Reschedule audit — set/incremented each time the customer moves the
    # booking to a new ``starts_at``. The merchant uses these to spot
    # repeat shufflers.
    rescheduled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    rescheduled_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )

    # Treatment-package redemption. When set, this booking spent one session
    # from the customer's purchased course; ``total_amount_cents`` is 0.
    treatment_package_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("customer_treatment_packages.id", ondelete="SET NULL"),
        nullable=True,
    )

    # Wellness-program redemption. Points at the specific per-service credit
    # pool inside a purchased program; cancelling restores +1 to that row.
    wellness_program_credit_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "customer_wellness_program_credits.id", ondelete="SET NULL"
        ),
        nullable=True,
    )

    # Follow-up linkage (dermatology et al.). ``parent_booking_id`` points at
    # the visit this one follows up on. ``followup_recommended_at`` is the
    # clinic's suggested date for a follow-up to THIS booking (a prompt for
    # the customer to book one).
    parent_booking_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("bookings.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    followup_recommended_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
