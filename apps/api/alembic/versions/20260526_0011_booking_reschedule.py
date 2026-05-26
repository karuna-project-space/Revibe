"""bookings.rescheduled_at + rescheduled_count

Revision ID: 20260526_0011
Revises: 20260525_0010
Create Date: 2026-05-26

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260526_0011"
down_revision: Union[str, None] = "20260525_0010"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "bookings",
        sa.Column("rescheduled_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "bookings",
        sa.Column(
            "rescheduled_count",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )


def downgrade() -> None:
    op.drop_column("bookings", "rescheduled_count")
    op.drop_column("bookings", "rescheduled_at")
