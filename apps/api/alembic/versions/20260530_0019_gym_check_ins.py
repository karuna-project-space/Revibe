"""gym / fitness member check-ins

Revision ID: 20260530_0019
Revises: 20260529_0018
Create Date: 2026-05-30

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260530_0019"
down_revision: Union[str, None] = "20260529_0018"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = sa.dialects.postgresql.UUID


def upgrade() -> None:
    op.create_table(
        "gym_check_ins",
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
            "subscription_id",
            UUID(as_uuid=True),
            sa.ForeignKey("subscriptions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("checked_in_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("checked_out_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "source", sa.String(16), nullable=False, server_default="self"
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
        sa.CheckConstraint(
            "source IN ('self', 'merchant')", name="ck_check_ins_source"
        ),
    )
    op.create_index(
        "ix_gym_check_ins_customer_id", "gym_check_ins", ["customer_id"]
    )
    op.create_index(
        "ix_gym_check_ins_vendor_id", "gym_check_ins", ["vendor_id"]
    )
    op.create_index(
        "ix_gym_check_ins_checked_in_at",
        "gym_check_ins",
        ["checked_in_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_gym_check_ins_checked_in_at", table_name="gym_check_ins"
    )
    op.drop_index("ix_gym_check_ins_vendor_id", table_name="gym_check_ins")
    op.drop_index("ix_gym_check_ins_customer_id", table_name="gym_check_ins")
    op.drop_table("gym_check_ins")
