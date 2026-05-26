from uuid import UUID

from sqlalchemy import Boolean, ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class VendorRegion(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A country the vendor operates in, with the currency they price in there.

    Declared during onboarding and editable on the Regions page. The set of
    regions defines the currencies a vendor can attach to services, promotions,
    and gift cards, and drives the region picker in the merchant portal.
    """

    __tablename__ = "vendor_regions"
    __table_args__ = (
        UniqueConstraint("vendor_id", "country", name="uq_vendor_regions_vendor_country"),
    )

    vendor_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    # ISO-3166-1 alpha-2, uppercase. Catalog-validated in the service layer.
    country: Mapped[str] = mapped_column(String(2), nullable=False)
    # ISO-4217. Snapshot of the country's default currency; mutable so a vendor
    # who legitimately prices outside the default (rare) can override.
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    is_primary: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
