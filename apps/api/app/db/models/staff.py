from datetime import date
from uuid import UUID

from sqlalchemy import Boolean, Date, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class VendorStaff(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A named practitioner / employee shown on the public vendor page."""

    __tablename__ = "vendor_staff"

    vendor_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    title: Mapped[str | None] = mapped_column(String(120), nullable=True)
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    photo_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    years_experience: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Free-form, comma-separated for now ("English, Hindi, Tamil").
    languages: Mapped[str | None] = mapped_column(String(255), nullable=True)
    display_order: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )


class VendorStaffCredential(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A certification / license attached to a staff member.

    Stored as content the merchant publishes, not as a verified attestation.
    A future iteration could add an admin-verified flag + proof storage.
    """

    __tablename__ = "vendor_staff_credentials"

    staff_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_staff.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    issuer: Mapped[str | None] = mapped_column(String(255), nullable=True)
    issued_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    expires_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    proof_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)


class VendorAmenity(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A facility / perk the vendor publishes.

    `amenity_key` matches the curated catalog in `app/services/amenity.py`.
    `custom_label` is set when the merchant chose the "Other" option to
    publish something not in the catalog yet.
    """

    __tablename__ = "vendor_amenities"

    vendor_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    amenity_key: Mapped[str] = mapped_column(String(64), nullable=False)
    custom_label: Mapped[str | None] = mapped_column(String(120), nullable=True)
