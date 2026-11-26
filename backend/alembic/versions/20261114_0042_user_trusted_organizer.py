"""add is_trusted_organizer to users table

Revision ID: 20261114_0042
Revises: 20261112_0041
Create Date: 2026-11-14
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "20261114_0042"
down_revision = "20261112_0041"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "is_trusted_organizer",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "is_trusted_organizer")
