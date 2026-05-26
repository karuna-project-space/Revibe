"""promotions + promotion_redemptions + booking discount cols

Revision ID: 20260523_0005
Revises: 20260523_0004
Create Date: 2026-05-23

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "20260523_0005"
down_revision: Union[str, None] = "20260523_0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "promotions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "vendor_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("vendors.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("code", sa.String(64), nullable=True),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("discount_type", sa.String(16), nullable=False),
        sa.Column("discount_value", sa.Numeric(10, 2), nullable=False),
        sa.Column(
            "service_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("services.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("max_redemptions", sa.Integer(), nullable=True),
        sa.Column("max_per_user", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("status", sa.String(16), nullable=False, server_default="active"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("vendor_id", "code", name="uq_promotions_vendor_code"),
        sa.CheckConstraint(
            "discount_type IN ('percent', 'fixed')", name="ck_promotions_discount_type"
        ),
        sa.CheckConstraint("discount_value > 0", name="ck_promotions_discount_positive"),
        sa.CheckConstraint(
            "(discount_type <> 'percent') OR (discount_value <= 100)",
            name="ck_promotions_percent_max_100",
        ),
        sa.CheckConstraint("starts_at < ends_at", name="ck_promotions_window"),
    )
    op.create_index(
        "ix_promotions_vendor_active",
        "promotions",
        ["vendor_id", "status", "starts_at", "ends_at"],
    )

    op.create_table(
        "promotion_redemptions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "promotion_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("promotions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "customer_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "booking_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("bookings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("amount_discounted_cents", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("booking_id", name="uq_promotion_redemptions_booking"),
    )
    op.create_index(
        "ix_promotion_redemptions_promo",
        "promotion_redemptions",
        ["promotion_id", "customer_id"],
    )

    # Booking discount cols
    op.add_column(
        "bookings", sa.Column("subtotal_amount_cents", sa.Integer(), nullable=True)
    )
    op.add_column(
        "bookings",
        sa.Column(
            "discount_amount_cents", sa.Integer(), nullable=False, server_default="0"
        ),
    )
    op.add_column(
        "bookings",
        sa.Column(
            "promotion_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("promotions.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("bookings", "promotion_id")
    op.drop_column("bookings", "discount_amount_cents")
    op.drop_column("bookings", "subtotal_amount_cents")
    op.drop_index(
        "ix_promotion_redemptions_promo", table_name="promotion_redemptions"
    )
    op.drop_table("promotion_redemptions")
    op.drop_index("ix_promotions_vendor_active", table_name="promotions")
    op.drop_table("promotions")
