from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class CancellationFee(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A late-cancellation fee owed by a customer.

    Created when a customer cancels a booking inside the free-cancellation
    window. Settled by automatically applying it to that customer's next
    booking in the same currency, or by an admin manually waiving it.

    Fees never expire on their own — they sit ``pending`` indefinitely.
    """

    __tablename__ = "cancellation_fees"

    user_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    # The booking whose cancellation produced the fee.
    source_booking_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("bookings.id", ondelete="SET NULL"),
        nullable=True,
    )
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    # pending | applied | waived
    status: Mapped[str] = mapped_column(
        String(16), default="pending", server_default="pending", index=True, nullable=False
    )

    # Set when the fee is automatically applied to a new booking.
    applied_to_booking_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("bookings.id", ondelete="SET NULL"),
        nullable=True,
    )
    applied_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Set when an admin waives the fee.
    waived_by: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    waived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    waived_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
