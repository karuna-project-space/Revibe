"""group classes, schedules, sessions, packages, class bookings

Revision ID: 20260528_0017
Revises: 20260527_0016
Create Date: 2026-05-28

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260528_0017"
down_revision: Union[str, None] = "20260527_0016"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = sa.dialects.postgresql.UUID


def _ts():
    return (
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )


def upgrade() -> None:
    op.create_table(
        "vendor_class_templates",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "vendor_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendors.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "location_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendor_locations.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "instructor_staff_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendor_staff.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "class_type", sa.String(32), nullable=False, server_default="yoga_class"
        ),
        sa.Column("capacity", sa.Integer(), nullable=False, server_default="20"),
        sa.Column(
            "duration_minutes", sa.Integer(), nullable=False, server_default="60"
        ),
        sa.Column("credit_cost", sa.Integer(), nullable=False, server_default="1"),
        sa.Column(
            "membership_eligible",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
        sa.Column(
            "is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        *_ts(),
        sa.CheckConstraint(
            "class_type IN ('yoga_class', 'meditation', 'retreat', 'corporate')",
            name="ck_class_templates_type",
        ),
        sa.CheckConstraint("capacity > 0", name="ck_class_templates_capacity"),
        sa.CheckConstraint(
            "duration_minutes > 0", name="ck_class_templates_duration"
        ),
        sa.CheckConstraint(
            "credit_cost >= 0", name="ck_class_templates_credit_cost"
        ),
    )
    op.create_index(
        "ix_vendor_class_templates_vendor_id",
        "vendor_class_templates",
        ["vendor_id"],
    )

    op.create_table(
        "vendor_class_schedule_rules",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "template_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendor_class_templates.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("day_of_week", sa.Integer(), nullable=False),
        sa.Column("start_time", sa.Time(), nullable=False),
        *_ts(),
        sa.CheckConstraint(
            "day_of_week BETWEEN 0 AND 6", name="ck_class_schedule_rules_dow"
        ),
        sa.UniqueConstraint(
            "template_id",
            "day_of_week",
            "start_time",
            name="uq_class_schedule_rules_slot",
        ),
    )
    op.create_index(
        "ix_vendor_class_schedule_rules_template_id",
        "vendor_class_schedule_rules",
        ["template_id"],
    )

    op.create_table(
        "vendor_class_sessions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "template_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendor_class_templates.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "vendor_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendors.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "location_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendor_locations.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "instructor_staff_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendor_staff.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("class_type", sa.String(32), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("capacity", sa.Integer(), nullable=False),
        sa.Column(
            "booked_count", sa.Integer(), nullable=False, server_default="0"
        ),
        sa.Column(
            "status", sa.String(16), nullable=False, server_default="scheduled"
        ),
        *_ts(),
        sa.CheckConstraint(
            "status IN ('scheduled', 'cancelled', 'completed')",
            name="ck_class_sessions_status",
        ),
        sa.UniqueConstraint(
            "template_id", "starts_at", name="uq_class_sessions_template_start"
        ),
    )
    op.create_index(
        "ix_vendor_class_sessions_vendor_id",
        "vendor_class_sessions",
        ["vendor_id"],
    )
    op.create_index(
        "ix_vendor_class_sessions_template_id",
        "vendor_class_sessions",
        ["template_id"],
    )
    op.create_index(
        "ix_vendor_class_sessions_starts_at",
        "vendor_class_sessions",
        ["starts_at"],
    )

    op.create_table(
        "vendor_class_packages",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "vendor_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendors.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("credit_count", sa.Integer(), nullable=False),
        sa.Column("price_amount_cents", sa.Integer(), nullable=False),
        sa.Column(
            "price_currency", sa.String(3), nullable=False, server_default="USD"
        ),
        sa.Column(
            "validity_days", sa.Integer(), nullable=False, server_default="90"
        ),
        sa.Column(
            "is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        *_ts(),
        sa.CheckConstraint("credit_count > 0", name="ck_class_packages_credits"),
        sa.CheckConstraint(
            "price_amount_cents > 0", name="ck_class_packages_price"
        ),
        sa.CheckConstraint("validity_days > 0", name="ck_class_packages_validity"),
    )
    op.create_index(
        "ix_vendor_class_packages_vendor_id",
        "vendor_class_packages",
        ["vendor_id"],
    )

    op.create_table(
        "customer_class_packages",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "customer_id",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "vendor_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendors.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "package_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendor_class_packages.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("credits_total", sa.Integer(), nullable=False),
        sa.Column("credits_remaining", sa.Integer(), nullable=False),
        sa.Column("purchased_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "status", sa.String(16), nullable=False, server_default="active"
        ),
        *_ts(),
        sa.CheckConstraint(
            "status IN ('active', 'expired', 'depleted')",
            name="ck_customer_class_packages_status",
        ),
        sa.CheckConstraint(
            "credits_remaining >= 0",
            name="ck_customer_class_packages_remaining",
        ),
    )
    op.create_index(
        "ix_customer_class_packages_customer_id",
        "customer_class_packages",
        ["customer_id"],
    )
    op.create_index(
        "ix_customer_class_packages_vendor_id",
        "customer_class_packages",
        ["vendor_id"],
    )
    op.create_index(
        "ix_customer_class_packages_expires_at",
        "customer_class_packages",
        ["expires_at"],
    )

    op.create_table(
        "vendor_class_bookings",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "session_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendor_class_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "customer_id",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "vendor_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendors.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("payment_method", sa.String(16), nullable=False),
        sa.Column(
            "customer_package_id",
            UUID(as_uuid=True),
            sa.ForeignKey("customer_class_packages.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "subscription_id",
            UUID(as_uuid=True),
            sa.ForeignKey("subscriptions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "credits_spent", sa.Integer(), nullable=False, server_default="0"
        ),
        sa.Column(
            "status", sa.String(16), nullable=False, server_default="booked"
        ),
        *_ts(),
        sa.CheckConstraint(
            "payment_method IN ('package', 'membership')",
            name="ck_class_bookings_payment_method",
        ),
        sa.CheckConstraint(
            "status IN ('booked', 'attended', 'cancelled', 'no_show')",
            name="ck_class_bookings_status",
        ),
    )
    op.create_index(
        "ix_vendor_class_bookings_session_id",
        "vendor_class_bookings",
        ["session_id"],
    )
    op.create_index(
        "ix_vendor_class_bookings_customer_id",
        "vendor_class_bookings",
        ["customer_id"],
    )
    op.create_index(
        "ix_vendor_class_bookings_vendor_id",
        "vendor_class_bookings",
        ["vendor_id"],
    )


def downgrade() -> None:
    op.drop_table("vendor_class_bookings")
    op.drop_table("customer_class_packages")
    op.drop_table("vendor_class_packages")
    op.drop_table("vendor_class_sessions")
    op.drop_table("vendor_class_schedule_rules")
    op.drop_table("vendor_class_templates")
