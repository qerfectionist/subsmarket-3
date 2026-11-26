"""add sale_mode and bundle_price_kzt to marketplace_listings

Revision ID: 20261124_0043
Revises: 20261114_0042
Create Date: 2026-11-24
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "20261124_0043"
down_revision = "20261114_0042"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "marketplace_listings",
        sa.Column(
            "sale_mode",
            sa.Text(),
            nullable=False,
            server_default=sa.text("'per_gb'"),
        ),
    )
    op.add_column(
        "marketplace_listings",
        sa.Column("bundle_price_kzt", sa.Integer(), nullable=True),
    )
    op.create_check_constraint(
        "marketplace_listing_sale_mode_ck",
        "marketplace_listings",
        "sale_mode in ('per_gb', 'bundle')",
    )
    op.create_check_constraint(
        "marketplace_listing_bundle_ck",
        "marketplace_listings",
        "(sale_mode = 'per_gb' and bundle_price_kzt is null) or "
        "(sale_mode = 'bundle' and bundle_price_kzt is not null and "
        "bundle_price_kzt > 0 and max_gb is not null and max_gb >= 1)",
    )


def downgrade() -> None:
    op.drop_constraint(
        "marketplace_listing_bundle_ck",
        "marketplace_listings",
        type_="check",
    )
    op.drop_constraint(
        "marketplace_listing_sale_mode_ck",
        "marketplace_listings",
        type_="check",
    )
    op.drop_column("marketplace_listings", "bundle_price_kzt")
    op.drop_column("marketplace_listings", "sale_mode")
