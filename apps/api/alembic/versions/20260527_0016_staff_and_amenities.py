"""vendor_staff + vendor_staff_credentials + vendor_amenities

Revision ID: 20260527_0016
Revises: 20260526_0015
Create Date: 2026-05-27

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260527_0016"
down_revision: Union[str, None] = "20260526_0015"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "vendor_staff",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "vendor_id",
            sa.dialects.postgresql.UUID(as_uuid=True),
            sa.ForeignKey("vendors.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("title", sa.String(120), nullable=True),
        sa.Column("bio", sa.Text(), nullable=True),
        sa.Column("photo_url", sa.String(1024), nullable=True),
        sa.Column("years_experience", sa.Integer(), nullable=True),
        sa.Column("languages", sa.String(255), nullable=True),
        sa.Column(
            "display_order", sa.Integer(), nullable=False, server_default="0"
        ),
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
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
    op.create_index("ix_vendor_staff_vendor_id", "vendor_staff", ["vendor_id"])

    op.create_table(
        "vendor_staff_credentials",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "staff_id",
            sa.dialects.postgresql.UUID(as_uuid=True),
            sa.ForeignKey("vendor_staff.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("issuer", sa.String(255), nullable=True),
        sa.Column("issued_at", sa.Date(), nullable=True),
        sa.Column("expires_at", sa.Date(), nullable=True),
        sa.Column("proof_url", sa.String(1024), nullable=True),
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
    op.create_index(
        "ix_vendor_staff_credentials_staff_id",
        "vendor_staff_credentials",
        ["staff_id"],
    )

    op.create_table(
        "vendor_amenities",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "vendor_id",
            sa.dialects.postgresql.UUID(as_uuid=True),
            sa.ForeignKey("vendors.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("amenity_key", sa.String(64), nullable=False),
        sa.Column("custom_label", sa.String(120), nullable=True),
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
        sa.UniqueConstraint(
            "vendor_id", "amenity_key", name="uq_vendor_amenities_vendor_key"
        ),
    )
    op.create_index(
        "ix_vendor_amenities_vendor_id", "vendor_amenities", ["vendor_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_vendor_amenities_vendor_id", table_name="vendor_amenities")
    op.drop_table("vendor_amenities")
    op.drop_index(
        "ix_vendor_staff_credentials_staff_id",
        table_name="vendor_staff_credentials",
    )
    op.drop_table("vendor_staff_credentials")
    op.drop_index("ix_vendor_staff_vendor_id", table_name="vendor_staff")
    op.drop_table("vendor_staff")
