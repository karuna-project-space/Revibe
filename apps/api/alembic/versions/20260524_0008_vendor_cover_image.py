"""vendors.cover_image_url

Revision ID: 20260524_0008
Revises: 20260523_0007
Create Date: 2026-05-24

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260524_0008"
down_revision: Union[str, None] = "20260523_0007"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "vendors",
        sa.Column("cover_image_url", sa.String(1024), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("vendors", "cover_image_url")
