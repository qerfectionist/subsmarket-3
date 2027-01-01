"""Replace 1-per-operator GB unique index with format dedup and add account dedup."""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "20261209_0048"
down_revision = "20261209_0047"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_index(
        "marketplace_listing_active_seller_operator_uq",
        table_name="marketplace_listings",
    )
    op.create_index(
        "marketplace_listing_active_per_gb_uq",
        "marketplace_listings",
        ["seller_user_id", "operator_id"],
        unique=True,
        postgresql_where=sa.text(
            "status in ('active', 'paused', 'expired') and sale_mode = 'per_gb'"
        ),
        sqlite_where=sa.text(
            "status in ('active', 'paused', 'expired') and sale_mode = 'per_gb'"
        ),
    )
    op.create_index(
        "marketplace_listing_active_bundle_uq",
        "marketplace_listings",
        ["seller_user_id", "operator_id", "max_gb"],
        unique=True,
        postgresql_where=sa.text(
            "status in ('active', 'paused', 'expired') and sale_mode = 'bundle'"
        ),
        sqlite_where=sa.text(
            "status in ('active', 'paused', 'expired') and sale_mode = 'bundle'"
        ),
    )
    op.execute(
        sa.text(
            """
            UPDATE marketplace_account_listings
            SET status = 'archived'
            WHERE id IN (
                SELECT id FROM (
                    SELECT
                        id,
                        ROW_NUMBER() OVER (
                            PARTITION BY
                                seller_user_id,
                                service_id,
                                plan_code,
                                period_months,
                                delivery
                            ORDER BY
                                CASE status
                                    WHEN 'active' THEN 0
                                    WHEN 'paused' THEN 1
                                    ELSE 2
                                END,
                                updated_at DESC,
                                id DESC
                        ) AS rn
                    FROM marketplace_account_listings
                    WHERE status IN ('active', 'paused', 'expired')
                      AND plan_code IS NOT NULL
                      AND period_months IS NOT NULL
                      AND delivery IS NOT NULL
                ) ranked
                WHERE rn > 1
            )
            """
        )
    )
    op.create_index(
        "marketplace_account_listing_active_terms_uq",
        "marketplace_account_listings",
        ["seller_user_id", "service_id", "plan_code", "period_months", "delivery"],
        unique=True,
        postgresql_where=sa.text(
            "status in ('active', 'paused', 'expired') "
            "and plan_code is not null "
            "and period_months is not null "
            "and delivery is not null"
        ),
        sqlite_where=sa.text(
            "status in ('active', 'paused', 'expired') "
            "and plan_code is not null "
            "and period_months is not null "
            "and delivery is not null"
        ),
    )


def downgrade() -> None:
    op.drop_index(
        "marketplace_account_listing_active_terms_uq",
        table_name="marketplace_account_listings",
    )
    op.drop_index(
        "marketplace_listing_active_bundle_uq",
        table_name="marketplace_listings",
    )
    op.drop_index(
        "marketplace_listing_active_per_gb_uq",
        table_name="marketplace_listings",
    )
    op.create_index(
        "marketplace_listing_active_seller_operator_uq",
        "marketplace_listings",
        ["seller_user_id", "operator_id"],
        unique=True,
        postgresql_where=sa.text("status in ('active', 'paused', 'expired')"),
        sqlite_where=sa.text("status in ('active', 'paused', 'expired')"),
    )
