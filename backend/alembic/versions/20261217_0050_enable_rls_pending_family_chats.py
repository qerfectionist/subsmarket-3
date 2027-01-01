"""Enable RLS and revoke public client grants on pending_family_chats."""

from __future__ import annotations

from sqlalchemy import text

from alembic import op

revision = "20261217_0050"
down_revision = "20261217_0049"
branch_labels = None
depends_on = None


def _has_role(role: str) -> bool:
    bind = op.get_bind()
    return bool(
        bind.execute(
            text("select 1 from pg_roles where rolname = :role"),
            {"role": role},
        ).scalar()
    )


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    op.execute(
        text('ALTER TABLE public."pending_family_chats" ENABLE ROW LEVEL SECURITY')
    )
    if _has_role("anon") and _has_role("authenticated"):
        op.execute(
            text(
                'REVOKE ALL ON TABLE public."pending_family_chats" '
                "FROM anon, authenticated"
            )
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    op.execute(
        text('ALTER TABLE public."pending_family_chats" DISABLE ROW LEVEL SECURITY')
    )
