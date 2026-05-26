from uuid import UUID

from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class VendorLocationImage(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Gallery image attached to a vendor location (shop).

    The location's headline 'shop image' lives on ``VendorLocation.cover_image_url``;
    this table stores supplementary photos shown in the gallery.
    """

    __tablename__ = "vendor_location_images"

    location_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_locations.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    url: Mapped[str] = mapped_column(String(1024), nullable=False)
    sort_order: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
