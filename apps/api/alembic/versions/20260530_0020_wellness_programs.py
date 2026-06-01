"""wellness programs (multi-service bundles) + booking redemption column

Revision ID: 20260530_0020
Revises: 20260530_0019
Create Date: 2026-05-30

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260530_0020"
down_revision: Union[str, None] = "20260530_0019"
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
        "vendor_wellness_programs",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "vendor_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendors.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("price_amount_cents", sa.Integer(), nullable=False),
        sa.Column(
            "price_currency", sa.String(3), nullable=False, server_default="USD"
        ),
        sa.Column(
            "validity_days", sa.Integer(), nullable=False, server_default="60"
        ),
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
        *_ts(),
        sa.CheckConstraint(
            "price_amount_cents > 0", name="ck_wellness_program_price"
        ),
        sa.CheckConstraint(
            "validity_days > 0", name="ck_wellness_program_validity"
        ),
    )
    op.create_index(
        "ix_vendor_wellness_programs_vendor_id",
        "vendor_wellness_programs",
        ["vendor_id"],
    )

    op.create_table(
        "vendor_wellness_program_items",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "program_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendor_wellness_programs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "service_id",
            UUID(as_uuid=True),
            sa.ForeignKey("services.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("quantity", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        *_ts(),
        sa.CheckConstraint("quantity > 0", name="ck_wellness_item_qty"),
        sa.UniqueConstraint(
            "program_id", "service_id", name="uq_wellness_item_program_service"
        ),
    )
    op.create_index(
        "ix_vendor_wellness_program_items_program_id",
        "vendor_wellness_program_items",
        ["program_id"],
    )

    op.create_table(
        "customer_wellness_programs",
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
            "program_id",
            UUID(as_uuid=True),
            sa.ForeignKey("vendor_wellness_programs.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("purchased_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "status", sa.String(16), nullable=False, server_default="active"
        ),
        *_ts(),
        sa.CheckConstraint(
            "status IN ('active', 'expired', 'depleted')",
            name="ck_customer_wellness_program_status",
        ),
    )
    op.create_index(
        "ix_customer_wellness_programs_customer_id",
        "customer_wellness_programs",
        ["customer_id"],
    )
    op.create_index(
        "ix_customer_wellness_programs_vendor_id",
        "customer_wellness_programs",
        ["vendor_id"],
    )
    op.create_index(
        "ix_customer_wellness_programs_expires_at",
        "customer_wellness_programs",
        ["expires_at"],
    )

    op.create_table(
        "customer_wellness_program_credits",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "customer_program_id",
            UUID(as_uuid=True),
            sa.ForeignKey(
                "customer_wellness_programs.id", ondelete="CASCADE"
            ),
            nullable=False,
        ),
        sa.Column(
            "service_id",
            UUID(as_uuid=True),
            sa.ForeignKey("services.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("total", sa.Integer(), nullable=False),
        sa.Column("remaining", sa.Integer(), nullable=False),
        *_ts(),
        sa.CheckConstraint("remaining >= 0", name="ck_wellness_credit_remaining"),
        sa.UniqueConstraint(
            "customer_program_id",
            "service_id",
            name="uq_wellness_credit_program_service",
        ),
    )
    op.create_index(
        "ix_customer_wellness_program_credits_customer_program_id",
        "customer_wellness_program_credits",
        ["customer_program_id"],
    )
    op.create_index(
        "ix_customer_wellness_program_credits_service_id",
        "customer_wellness_program_credits",
        ["service_id"],
    )

    op.add_column(
        "bookings",
        sa.Column(
            "wellness_program_credit_id",
            UUID(as_uuid=True),
            sa.ForeignKey(
                "customer_wellness_program_credits.id", ondelete="SET NULL"
            ),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("bookings", "wellness_program_credit_id")
    op.drop_table("customer_wellness_program_credits")
    op.drop_table("customer_wellness_programs")
    op.drop_table("vendor_wellness_program_items")
    op.drop_table("vendor_wellness_programs")
