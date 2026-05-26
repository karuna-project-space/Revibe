"""vendor_locations.region_id + cover_image_url + vendor_location_images

Revision ID: 20260526_0013
Revises: 20260526_0012
Create Date: 2026-05-26

Backfill strategy:
    For every (vendor_id, country) in vendor_locations, ensure a matching row
    exists in vendor_regions. If missing, insert one with the country's default
    currency (from a hardcoded map) and is_primary=true. Then set
    vendor_locations.region_id to that region's id.

    This keeps existing seeded vendors functional: their locations end up tied
    to a region without forcing the merchant to re-run onboarding.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260526_0013"
down_revision: Union[str, None] = "20260526_0012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


COUNTRY_DEFAULT_CURRENCY = {
    "US": "USD",
    "CA": "CAD",
    "GB": "GBP",
    "IN": "INR",
    "AE": "AED",
    "SG": "SGD",
    "AU": "AUD",
    "DE": "EUR",
    "FR": "EUR",
    "ES": "EUR",
    "IT": "EUR",
    "NL": "EUR",
    "JP": "JPY",
    "MX": "MXN",
    "BR": "BRL",
}


def upgrade() -> None:
    # ---- locations gain region_id + cover_image_url ----
    op.add_column(
        "vendor_locations",
        sa.Column(
            "region_id",
            sa.dialects.postgresql.UUID(as_uuid=True),
            sa.ForeignKey("vendor_regions.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index(
        "ix_vendor_locations_region_id", "vendor_locations", ["region_id"]
    )
    op.add_column(
        "vendor_locations",
        sa.Column("cover_image_url", sa.String(1024), nullable=True),
    )

    # ---- gallery table ----
    op.create_table(
        "vendor_location_images",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "location_id",
            sa.dialects.postgresql.UUID(as_uuid=True),
            sa.ForeignKey("vendor_locations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("storage_key", sa.String(512), nullable=False),
        sa.Column("url", sa.String(1024), nullable=False),
        sa.Column(
            "sort_order",
            sa.Integer(),
            nullable=False,
            server_default="0",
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
    op.create_index(
        "ix_vendor_location_images_location_id",
        "vendor_location_images",
        ["location_id"],
    )

    # ---- backfill: ensure a region exists per (vendor, country),
    # then set region_id on existing locations ----
    bind = op.get_bind()

    # Find distinct (vendor_id, country) pairs that don't yet have a region.
    rows = bind.execute(
        sa.text(
            """
            SELECT DISTINCT vl.vendor_id, UPPER(vl.country) AS country
            FROM vendor_locations vl
            WHERE vl.deleted_at IS NULL
              AND NOT EXISTS (
                SELECT 1 FROM vendor_regions vr
                WHERE vr.vendor_id = vl.vendor_id
                  AND vr.country = UPPER(vl.country)
                  AND vr.deleted_at IS NULL
              )
            """
        )
    ).fetchall()

    for vendor_id, country in rows:
        currency = COUNTRY_DEFAULT_CURRENCY.get(country)
        if currency is None:
            # Unknown country in seeded data — default to USD as a safe stub.
            currency = "USD"
        # If this vendor has no primary region yet, make this one primary.
        has_primary = bind.execute(
            sa.text(
                """
                SELECT 1 FROM vendor_regions
                WHERE vendor_id = :v AND is_primary = true AND deleted_at IS NULL
                LIMIT 1
                """
            ),
            {"v": vendor_id},
        ).first()
        bind.execute(
            sa.text(
                """
                INSERT INTO vendor_regions (id, vendor_id, country, currency, is_primary)
                VALUES (gen_random_uuid(), :v, :c, :cur, :p)
                """
            ),
            {
                "v": vendor_id,
                "c": country,
                "cur": currency,
                "p": not has_primary,
            },
        )

    # Now set region_id on every location to the region matching its country.
    bind.execute(
        sa.text(
            """
            UPDATE vendor_locations vl
            SET region_id = vr.id
            FROM vendor_regions vr
            WHERE vl.vendor_id = vr.vendor_id
              AND UPPER(vl.country) = vr.country
              AND vr.deleted_at IS NULL
              AND vl.deleted_at IS NULL
              AND vl.region_id IS NULL
            """
        )
    )


def downgrade() -> None:
    op.drop_index(
        "ix_vendor_location_images_location_id",
        table_name="vendor_location_images",
    )
    op.drop_table("vendor_location_images")
    op.drop_column("vendor_locations", "cover_image_url")
    op.drop_index(
        "ix_vendor_locations_region_id", table_name="vendor_locations"
    )
    op.drop_column("vendor_locations", "region_id")
