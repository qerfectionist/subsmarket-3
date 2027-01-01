"""Add user pro_expires_at and payment requisite phone_hmac for anti-abuse."""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "20261209_0047"
down_revision = "20261130_0046"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("pro_expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "family_payment_requisites",
        sa.Column("phone_hmac", sa.Text(), nullable=True),
    )
    op.create_index(
        "family_payment_requisites_phone_hmac_idx",
        "family_payment_requisites",
        ["phone_hmac"],
    )


def downgrade() -> None:
    op.drop_index(
        "family_payment_requisites_phone_hmac_idx",
        table_name="family_payment_requisites",
    )
    op.drop_column("family_payment_requisites", "phone_hmac")
    op.drop_column("users", "pro_expires_at")
