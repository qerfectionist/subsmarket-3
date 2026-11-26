"""family invites: enforce 6-digit codes only

Revision ID: 20261112_0040
Revises: 20261111_0042
Create Date: 2026-11-12
"""

from __future__ import annotations

import secrets

import sqlalchemy as sa

from alembic import op

revision = "20261112_0040"
down_revision = "20261111_0042"
branch_labels = None
depends_on = None

TABLE = "family_invites"
CONSTRAINT_NAME = "family_invite_code_length_ck"


def upgrade() -> None:
    conn = op.get_bind()
    existing_codes = {
        row[0]
        for row in conn.execute(sa.text("SELECT code FROM family_invites")).fetchall()
    }
    legacy_rows = conn.execute(
        sa.text("SELECT id FROM family_invites WHERE length(code) <> 6")
    ).fetchall()
    for (invite_id,) in legacy_rows:
        candidate = f"{secrets.randbelow(1_000_000):06d}"
        while candidate in existing_codes:
            candidate = f"{secrets.randbelow(1_000_000):06d}"
        existing_codes.add(candidate)
        conn.execute(
            sa.text("UPDATE family_invites SET code = :code WHERE id = :id"),
            {"code": candidate, "id": invite_id},
        )

    op.drop_constraint(CONSTRAINT_NAME, TABLE, type_="check")
    op.create_check_constraint(
        CONSTRAINT_NAME,
        TABLE,
        "length(code) = 6",
    )


def downgrade() -> None:
    op.drop_constraint(CONSTRAINT_NAME, TABLE, type_="check")
    op.create_check_constraint(
        CONSTRAINT_NAME,
        TABLE,
        "length(code) in (6, 8)",
    )
