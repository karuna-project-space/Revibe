from datetime import time
from uuid import UUID

from sqlalchemy import Boolean, ForeignKey, Integer, Time, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class VendorHours(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Weekly opening hours, one row per day of week (0=Mon … 6=Sun)."""

    __tablename__ = "vendor_hours"
    __table_args__ = (
        UniqueConstraint("vendor_id", "day_of_week", name="uq_vendor_hours_vendor_day"),
    )

    vendor_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    day_of_week: Mapped[int] = mapped_column(Integer, nullable=False)
    is_closed: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    open_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    close_time: Mapped[time | None] = mapped_column(Time, nullable=True)
