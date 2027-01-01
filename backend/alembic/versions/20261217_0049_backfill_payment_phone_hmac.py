"""Backfill canonical phone_hmac blind index on existing family payment requisites."""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op
from subsmarket.families.crypto import (
    canonicalize_payment_phone,
    compute_payment_phone_hmac,
    decrypt_payment_requisite,
)

revision = "20261217_0049"
down_revision = "20261209_0048"
branch_labels = None
depends_on = None

requisites_table = sa.table(
    "family_payment_requisites",
    sa.column("id", sa.Uuid()),
    sa.column("encrypted_phone", sa.Text()),
    sa.column("phone_hmac", sa.Text()),
)


def upgrade() -> None:
    bind = op.get_bind()
    rows = bind.execute(
        sa.select(
            requisites_table.c.id,
            requisites_table.c.encrypted_phone,
            requisites_table.c.phone_hmac,
        )
    ).all()
    for row in rows:
        raw_phone = decrypt_payment_requisite(row.encrypted_phone)
        canonical_phone = canonicalize_payment_phone(raw_phone)
        expected_hmac = compute_payment_phone_hmac(canonical_phone)
        if row.phone_hmac != expected_hmac:
            bind.execute(
                requisites_table.update()
                .where(requisites_table.c.id == row.id)
                .values(phone_hmac=expected_hmac)
            )


def downgrade() -> None:
    # Data backfill is non-destructive and compatible with 20261209_0047/0048 schema.
    pass
