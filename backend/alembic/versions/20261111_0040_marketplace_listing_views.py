"""add unique view counters and view log tables for marketplace listings

Revision ID: 20261111_0040
Revises: 20261102_0039
Create Date: 2026-11-11
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "20261111_0040"
down_revision = "20261102_0039"
branch_labels = None
depends_on = None

VIEW_TABLES = ("marketplace_listing_views", "marketplace_account_listing_views")


def _harden_postgresql_table(table_name: str) -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return
    op.execute(sa.text(f'ALTER TABLE public."{table_name}" ENABLE ROW LEVEL SECURITY'))
    has_roles = bind.scalar(
        sa.text(
            "select count(*) from pg_roles where rolname in ('anon', 'authenticated')"
        )
    )
    if has_roles == 2:
        op.execute(
            sa.text(
                f'REVOKE ALL ON TABLE public."{table_name}" FROM anon, authenticated'
            )
        )


def upgrade() -> None:
    op.add_column(
        "marketplace_listings",
        sa.Column(
            "views_count",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )
    op.create_check_constraint(
        "marketplace_listing_views_ck",
        "marketplace_listings",
        "views_count >= 0",
    )

    op.add_column(
        "marketplace_account_listings",
        sa.Column(
            "views_count",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )
    op.create_check_constraint(
        "marketplace_account_listing_views_ck",
        "marketplace_account_listings",
        "views_count >= 0",
    )

    op.create_table(
        "marketplace_listing_views",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "listing_id",
            sa.Uuid(),
            sa.ForeignKey("marketplace_listings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "viewer_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "listing_id",
            "viewer_user_id",
            name="marketplace_listing_view_uq",
        ),
    )
    op.create_index(
        "marketplace_listing_view_listing_idx",
        "marketplace_listing_views",
        ["listing_id"],
    )

    op.create_table(
        "marketplace_account_listing_views",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "listing_id",
            sa.Uuid(),
            sa.ForeignKey("marketplace_account_listings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "viewer_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "listing_id",
            "viewer_user_id",
            name="marketplace_account_listing_view_uq",
        ),
    )
    op.create_index(
        "marketplace_account_listing_view_listing_idx",
        "marketplace_account_listing_views",
        ["listing_id"],
    )

    for table_name in VIEW_TABLES:
        _harden_postgresql_table(table_name)


def downgrade() -> None:
    op.drop_index(
        "marketplace_account_listing_view_listing_idx",
        table_name="marketplace_account_listing_views",
    )
    op.drop_table("marketplace_account_listing_views")
    op.drop_index(
        "marketplace_listing_view_listing_idx",
        table_name="marketplace_listing_views",
    )
    op.drop_table("marketplace_listing_views")
    op.drop_constraint(
        "marketplace_account_listing_views_ck",
        "marketplace_account_listings",
        type_="check",
    )
    op.drop_column("marketplace_account_listings", "views_count")
    op.drop_constraint(
        "marketplace_listing_views_ck",
        "marketplace_listings",
        type_="check",
    )
    op.drop_column("marketplace_listings", "views_count")
