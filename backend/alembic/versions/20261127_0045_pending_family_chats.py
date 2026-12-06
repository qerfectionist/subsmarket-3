"""Add pending_family_chats table for pre-creation Telegram group linking."""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "20261127_0045"
down_revision = "20261125_0044"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "pending_family_chats",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "owner_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("connect_token", sa.Text(), nullable=False, unique=True),
        sa.Column("status", sa.Text(), nullable=False, server_default="pending"),
        sa.Column("telegram_chat_id", sa.BigInteger(), nullable=True, unique=True),
        sa.Column("encrypted_invite_url", sa.Text(), nullable=True),
        sa.Column("connected_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "status in ('pending', 'connected', 'claimed')",
            name="pending_family_chat_status_ck",
        ),
    )
    op.create_index(
        "ix_pending_family_chats_owner_user_id",
        "pending_family_chats",
        ["owner_user_id"],
    )

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute(
            sa.text(
                'ALTER TABLE public."pending_family_chats" '
                "ENABLE ROW LEVEL SECURITY"
            )
        )
        has_roles = bind.scalar(
            sa.text(
                "select count(*) from pg_roles "
                "where rolname in ('anon', 'authenticated')"
            )
        )
        if has_roles == 2:
            op.execute(
                sa.text(
                    'REVOKE ALL ON TABLE public."pending_family_chats" '
                    "FROM anon, authenticated"
                )
            )


def downgrade() -> None:
    op.drop_index(
        "ix_pending_family_chats_owner_user_id",
        table_name="pending_family_chats",
    )
    op.drop_table("pending_family_chats")
