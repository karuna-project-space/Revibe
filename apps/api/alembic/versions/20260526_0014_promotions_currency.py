"""promotions.currency

Revision ID: 20260526_0014
Revises: 20260526_0013
Create Date: 2026-05-26

Adds a per-promotion currency. Defaults to USD on insert; backfills existing
rows from the vendor's primary region currency (falling back to USD).
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260526_0014"
down_revision: Union[str, None] = "20260526_0013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "promotions",
        sa.Column(
            "currency",
            sa.String(3),
            nullable=False,
            server_default="USD",
        ),
    )

    # Backfill: pull the primary region currency for each vendor and apply it
    # to all that vendor's existing promotions.
    op.execute(
        """
        UPDATE promotions p
        SET currency = vr.currency
        FROM vendor_regions vr
        WHERE vr.vendor_id = p.vendor_id
          AND vr.is_primary = true
          AND vr.deleted_at IS NULL
        """
    )


def downgrade() -> None:
    op.drop_column("promotions", "currency")
