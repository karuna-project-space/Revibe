"""treatment packages + booking follow-up / package columns

Revision ID: 20260529_0018
Revises: 20260528_0017
Create Date: 2026-05-29

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260529_0018"
down_revision: Union[str, None] = "20260528_0017"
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
        "vendor_treatment_packages",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "vendor_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendors.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "service_id",
            UUID(as_uuid=True),
            sa.ForeignKey("services.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("session_count", sa.Integer(), nullable=False),
        sa.Column("price_amount_cents", sa.Integer(), nullable=False),
        sa.Column(
            "price_currency", sa.String(3), nullable=False, server_default="USD"
        ),
        sa.Column(
            "validity_days", sa.Integer(), nullable=False, server_default="180"
        ),
        sa.Column(
            "is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        *_ts(),
        sa.CheckConstraint("session_count > 0", name="ck_treatment_pkg_sessions"),
        sa.CheckConstraint(
            "price_amount_cents > 0", name="ck_treatment_pkg_price"
        ),
        sa.CheckConstraint("validity_days > 0", name="ck_treatment_pkg_validity"),
    )
    op.create_index(
        "ix_vendor_treatment_packages_vendor_id",
        "vendor_treatment_packages",
        ["vendor_id"],
    )
    op.create_index(
        "ix_vendor_treatment_packages_service_id",
        "vendor_treatment_packages",
        ["service_id"],
    )

    op.create_table(
        "customer_treatment_packages",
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
            sa.ForeignKey("vendor_treatment_packages.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "service_id",
            UUID(as_uuid=True),
            sa.ForeignKey("services.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("sessions_total", sa.Integer(), nullable=False),
        sa.Column("sessions_remaining", sa.Integer(), nullable=False),
        sa.Column("purchased_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "status", sa.String(16), nullable=False, server_default="active"
        ),
        *_ts(),
        sa.CheckConstraint(
            "status IN ('active', 'expired', 'depleted')",
            name="ck_customer_treatment_pkg_status",
        ),
        sa.CheckConstraint(
            "sessions_remaining >= 0",
            name="ck_customer_treatment_pkg_remaining",
        ),
    )
    op.create_index(
        "ix_customer_treatment_packages_customer_id",
        "customer_treatment_packages",
        ["customer_id"],
    )
    op.create_index(
        "ix_customer_treatment_packages_vendor_id",
        "customer_treatment_packages",
        ["vendor_id"],
    )
    op.create_index(
        "ix_customer_treatment_packages_service_id",
        "customer_treatment_packages",
        ["service_id"],
    )
    op.create_index(
        "ix_customer_treatment_packages_expires_at",
        "customer_treatment_packages",
        ["expires_at"],
    )

    # New booking columns: package redemption + follow-up linkage.
    op.add_column(
        "bookings",
        sa.Column(
            "treatment_package_id",
            UUID(as_uuid=True),
            sa.ForeignKey("customer_treatment_packages.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "bookings",
        sa.Column(
            "parent_booking_id",
            UUID(as_uuid=True),
            sa.ForeignKey("bookings.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "bookings",
        sa.Column(
            "followup_recommended_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )
    op.create_index(
        "ix_bookings_parent_booking_id", "bookings", ["parent_booking_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_bookings_parent_booking_id", table_name="bookings")
    op.drop_column("bookings", "followup_recommended_at")
    op.drop_column("bookings", "parent_booking_id")
    op.drop_column("bookings", "treatment_package_id")
    op.drop_table("customer_treatment_packages")
    op.drop_table("vendor_treatment_packages")
