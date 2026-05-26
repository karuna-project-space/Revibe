"""gift card offering, gift cards, redemptions + booking gift card cols

Revision ID: 20260523_0006
Revises: 20260523_0005
Create Date: 2026-05-23

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "20260523_0006"
down_revision: Union[str, None] = "20260523_0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "gift_card_offerings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "vendor_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("vendors.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column(
            "denominations_cents",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "allow_custom_amount",
            sa.Boolean(),
            nullable=False,
            server_default="false",
        ),
        sa.Column("min_amount_cents", sa.Integer(), nullable=True),
        sa.Column("max_amount_cents", sa.Integer(), nullable=True),
        sa.Column("validity_days", sa.Integer(), nullable=False, server_default="365"),
        sa.Column("currency", sa.String(3), nullable=False, server_default="USD"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("vendor_id", name="uq_gift_card_offerings_vendor"),
        sa.CheckConstraint(
            "validity_days BETWEEN 1 AND 1825", name="ck_offering_validity_days"
        ),
    )

    op.create_table(
        "gift_cards",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "vendor_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("vendors.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("code", sa.String(32), nullable=False),
        sa.Column(
            "purchaser_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("recipient_name", sa.String(255), nullable=True),
        sa.Column("recipient_email", sa.String(255), nullable=True),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("initial_amount_cents", sa.Integer(), nullable=False),
        sa.Column("current_balance_cents", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False, server_default="USD"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("purchased_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("code", name="uq_gift_cards_code"),
        sa.CheckConstraint("initial_amount_cents > 0", name="ck_gift_cards_initial_pos"),
        sa.CheckConstraint(
            "current_balance_cents >= 0 AND current_balance_cents <= initial_amount_cents",
            name="ck_gift_cards_balance_range",
        ),
    )
    op.create_index("ix_gift_cards_code", "gift_cards", ["code"])
    op.create_index("ix_gift_cards_vendor", "gift_cards", ["vendor_id"])
    op.create_index("ix_gift_cards_purchaser", "gift_cards", ["purchaser_user_id"])

    op.create_table(
        "gift_card_redemptions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "gift_card_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("gift_cards.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "booking_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("bookings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("amount_cents", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("booking_id", name="uq_gift_card_redemptions_booking"),
    )

    # Booking gift card cols
    op.add_column(
        "bookings",
        sa.Column(
            "gift_card_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("gift_cards.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "bookings",
        sa.Column(
            "gift_card_redeemed_cents",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )


def downgrade() -> None:
    op.drop_column("bookings", "gift_card_redeemed_cents")
    op.drop_column("bookings", "gift_card_id")
    op.drop_table("gift_card_redemptions")
    op.drop_index("ix_gift_cards_purchaser", table_name="gift_cards")
    op.drop_index("ix_gift_cards_vendor", table_name="gift_cards")
    op.drop_index("ix_gift_cards_code", table_name="gift_cards")
    op.drop_table("gift_cards")
    op.drop_table("gift_card_offerings")
