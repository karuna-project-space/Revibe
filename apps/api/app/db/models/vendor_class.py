"""Group classes for membership/class-flow vendors (yoga, meditation, etc.).

The booking model elsewhere is 1:1 (one customer, one slot). Classes are
1:many — a single scheduled session has a capacity and many enrolments.

Money never changes hands per class: a customer attends either by spending
credits from a purchased package, or because they hold an active membership.
Times are stored/interpreted as UTC for now, matching the booking MVP.
"""

from datetime import datetime, time
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    Time,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

# yoga_class | meditation | retreat | corporate
CLASS_TYPES = ("yoga_class", "meditation", "retreat", "corporate")


class VendorClassTemplate(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A recurring class definition. Sessions are generated from its rules."""

    __tablename__ = "vendor_class_templates"
    __table_args__ = (
        CheckConstraint(
            "class_type IN ('yoga_class', 'meditation', 'retreat', 'corporate')",
            name="ck_class_templates_type",
        ),
        CheckConstraint("capacity > 0", name="ck_class_templates_capacity"),
        CheckConstraint(
            "duration_minutes > 0", name="ck_class_templates_duration"
        ),
        CheckConstraint("credit_cost >= 0", name="ck_class_templates_credit_cost"),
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
    instructor_staff_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_staff.id", ondelete="SET NULL"),
        nullable=True,
    )

    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    class_type: Mapped[str] = mapped_column(
        String(32), nullable=False, default="yoga_class"
    )
    capacity: Mapped[int] = mapped_column(Integer, nullable=False, default=20)
    duration_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=60
    )
    # Credits a single booking costs against a package. Membership attendance
    # ignores this. 0 means free for anyone (rare).
    credit_cost: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default="1"
    )
    # Whether an active membership grants attendance without spending credits.
    membership_eligible: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )


class VendorClassScheduleRule(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """One weekly recurring slot for a template (e.g. Mon 18:00 UTC).

    `day_of_week` follows Python's `date.weekday()`: Monday=0 … Sunday=6.
    """

    __tablename__ = "vendor_class_schedule_rules"
    __table_args__ = (
        CheckConstraint(
            "day_of_week BETWEEN 0 AND 6",
            name="ck_class_schedule_rules_dow",
        ),
        UniqueConstraint(
            "template_id",
            "day_of_week",
            "start_time",
            name="uq_class_schedule_rules_slot",
        ),
    )

    template_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_class_templates.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    day_of_week: Mapped[int] = mapped_column(Integer, nullable=False)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)


class VendorClassSession(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A concrete dated occurrence customers enrol in.

    Fields like `title`/`capacity`/`instructor` are snapshotted from the
    template at generation time so editing the template doesn't rewrite
    history for sessions that already have enrolments.
    """

    __tablename__ = "vendor_class_sessions"
    __table_args__ = (
        CheckConstraint(
            "status IN ('scheduled', 'cancelled', 'completed')",
            name="ck_class_sessions_status",
        ),
        UniqueConstraint(
            "template_id", "starts_at", name="uq_class_sessions_template_start"
        ),
    )

    template_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_class_templates.id", ondelete="CASCADE"),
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
    instructor_staff_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_staff.id", ondelete="SET NULL"),
        nullable=True,
    )

    title: Mapped[str] = mapped_column(String(160), nullable=False)
    class_type: Mapped[str] = mapped_column(String(32), nullable=False)
    starts_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    ends_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    booked_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="scheduled", server_default="scheduled"
    )


class VendorClassPackage(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A credit pack a vendor sells (e.g. 10 classes / $150 / valid 90 days)."""

    __tablename__ = "vendor_class_packages"
    __table_args__ = (
        CheckConstraint("credit_count > 0", name="ck_class_packages_credits"),
        CheckConstraint(
            "price_amount_cents > 0", name="ck_class_packages_price"
        ),
        CheckConstraint(
            "validity_days > 0", name="ck_class_packages_validity"
        ),
    )

    vendor_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    credit_count: Mapped[int] = mapped_column(Integer, nullable=False)
    price_amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    price_currency: Mapped[str] = mapped_column(
        String(3), nullable=False, default="USD"
    )
    validity_days: Mapped[int] = mapped_column(Integer, nullable=False, default=90)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )


class CustomerClassPackage(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A package a customer has purchased; the credit wallet they spend from."""

    __tablename__ = "customer_class_packages"
    __table_args__ = (
        CheckConstraint(
            "status IN ('active', 'expired', 'depleted')",
            name="ck_customer_class_packages_status",
        ),
        CheckConstraint(
            "credits_remaining >= 0",
            name="ck_customer_class_packages_remaining",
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
    package_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_class_packages.id", ondelete="RESTRICT"),
        nullable=False,
    )
    credits_total: Mapped[int] = mapped_column(Integer, nullable=False)
    credits_remaining: Mapped[int] = mapped_column(Integer, nullable=False)
    purchased_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="active", server_default="active"
    )


class VendorClassBooking(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A customer's enrolment in one class session."""

    __tablename__ = "vendor_class_bookings"
    __table_args__ = (
        CheckConstraint(
            "payment_method IN ('package', 'membership')",
            name="ck_class_bookings_payment_method",
        ),
        CheckConstraint(
            "status IN ('booked', 'attended', 'cancelled', 'no_show')",
            name="ck_class_bookings_status",
        ),
    )

    session_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendor_class_sessions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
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
    payment_method: Mapped[str] = mapped_column(String(16), nullable=False)
    customer_package_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("customer_class_packages.id", ondelete="SET NULL"),
        nullable=True,
    )
    subscription_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("subscriptions.id", ondelete="SET NULL"),
        nullable=True,
    )
    credits_spent: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="booked", server_default="booked"
    )
