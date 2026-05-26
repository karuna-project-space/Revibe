"""platform_settings + cancellation_fees + booking cancel fields

Revision ID: 20260525_0010
Revises: 20260525_0009
Create Date: 2026-05-25

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260525_0010"
down_revision: Union[str, None] = "20260525_0009"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ---- platform_settings (single-row config) -------------------------
    op.create_table(
        "platform_settings",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "free_cancellation_hours",
            sa.Integer(),
            nullable=False,
            server_default="2",
        ),
        sa.Column(
            "late_cancellation_fee_cents",
            sa.Integer(),
            nullable=False,
            server_default="2000",
        ),
        sa.Column(
            "late_cancellation_fee_currency",
            sa.String(3),
            nullable=False,
            server_default="USD",
        ),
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

    # ---- cancellation_fees --------------------------------------------
    op.create_table(
        "cancellation_fees",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            sa.dialects.postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "source_booking_id",
            sa.dialects.postgresql.UUID(as_uuid=True),
            sa.ForeignKey("bookings.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("amount_cents", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column(
            "status",
            sa.String(16),
            nullable=False,
            server_default="pending",
        ),
        sa.Column(
            "applied_to_booking_id",
            sa.dialects.postgresql.UUID(as_uuid=True),
            sa.ForeignKey("bookings.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("applied_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "waived_by",
            sa.dialects.postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("waived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("waived_reason", sa.Text(), nullable=True),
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
    op.create_index("ix_cancellation_fees_user_id", "cancellation_fees", ["user_id"])
    op.create_index("ix_cancellation_fees_status", "cancellation_fees", ["status"])

    # ---- bookings: cancel metadata + late fee inheritance --------------
    op.add_column(
        "bookings",
        sa.Column(
            "late_fee_amount_cents",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )
    op.add_column(
        "bookings",
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column("bookings", sa.Column("cancelled_by", sa.String(16), nullable=True))
    op.add_column("bookings", sa.Column("cancellation_reason", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("bookings", "cancellation_reason")
    op.drop_column("bookings", "cancelled_by")
    op.drop_column("bookings", "cancelled_at")
    op.drop_column("bookings", "late_fee_amount_cents")
    op.drop_index("ix_cancellation_fees_status", table_name="cancellation_fees")
    op.drop_index("ix_cancellation_fees_user_id", table_name="cancellation_fees")
    op.drop_table("cancellation_fees")
    op.drop_table("platform_settings")
