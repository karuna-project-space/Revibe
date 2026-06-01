"""Gym / fitness member check-ins.

A check-in records a member walking in. Validated against their active
subscription with the vendor at the moment of arrival. Optional check-out
records when they leave (manual on the merchant side; self-service flow
just logs the in time).
"""

from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class GymCheckIn(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "gym_check_ins"
    __table_args__ = (
        CheckConstraint(
            "source IN ('self', 'merchant')", name="ck_check_ins_source"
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
        ForeignKey("vendors.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    location_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_locations.id", ondelete="SET NULL"),
        nullable=True,
    )
    # Which membership this visit counts against. Nullable so a drop-in or
    # PT-only check-in can still be recorded if the policy is ever relaxed,
    # but the service currently requires an active sub.
    subscription_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("subscriptions.id", ondelete="SET NULL"),
        nullable=True,
    )
    checked_in_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    checked_out_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # 'self' (customer tapped Check in on mobile) or 'merchant' (front-desk
    # logged them in manually).
    source: Mapped[str] = mapped_column(
        String(16), nullable=False, default="self", server_default="self"
    )
