"""yearly family payment proofs and moderation statuses

Revision ID: 20261112_0041
Revises: 20261112_0040
Create Date: 2026-11-12
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "20261112_0041"
down_revision = "20261112_0040"
branch_labels = None
depends_on = None

NEW_STATUSES = (
    "status in ('pending_review', 'active', 'full', 'closing', 'closed', 'rejected')"
)
OLD_STATUSES = "status in ('active', 'full', 'closing', 'closed')"


def _replace_families_status_check(expr: str) -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        rows = bind.execute(
            sa.text(
                "SELECT conname, pg_get_constraintdef(oid) "
                "FROM pg_constraint "
                "WHERE conrelid = 'families'::regclass AND contype = 'c'"
            )
        ).fetchall()
        for conname, condef in rows:
            if "status" in (condef or ""):
                op.drop_constraint(conname, "families", type_="check")
        op.create_check_constraint("families_status_check", "families", expr)
    else:
        with op.batch_alter_table("families") as batch_op:
            batch_op.create_check_constraint("families_status_check", expr)


def upgrade() -> None:
    op.add_column(
        "families",
        sa.Column(
            "payment_proof_verified_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )
    _replace_families_status_check(NEW_STATUSES)

    op.create_table(
        "family_payment_proofs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "family_id",
            sa.Uuid(),
            sa.ForeignKey("families.id", ondelete="CASCADE"),
            nullable=True,
            unique=True,
        ),
        sa.Column(
            "uploader_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id"),
            nullable=False,
        ),
        sa.Column("content_type", sa.Text(), nullable=False),
        sa.Column("file_size", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.Text(), nullable=False),
        sa.Column("file_data", sa.LargeBinary(), nullable=False),
        sa.Column("telegram_file_id", sa.Text(), nullable=True),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("reviewed_by_telegram_id", sa.BigInteger(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status in ('uploaded', 'pending', 'approved', 'rejected')",
            name="family_payment_proof_status_ck",
        ),
        sa.CheckConstraint(
            "content_type in ('image/png', 'image/jpeg', 'image/webp')",
            name="family_payment_proof_mime_ck",
        ),
        sa.CheckConstraint(
            "file_size > 0 and file_size <= 5242880",
            name="family_payment_proof_size_ck",
        ),
    )
    op.create_index(
        "family_payment_proofs_uploader_idx",
        "family_payment_proofs",
        ["uploader_user_id"],
    )
    op.create_index(
        "family_payment_proofs_status_idx",
        "family_payment_proofs",
        ["status"],
    )

    if op.get_bind().dialect.name == "postgresql":
        op.execute(
            sa.text(
                'ALTER TABLE public."family_payment_proofs" ENABLE ROW LEVEL SECURITY'
            )
        )
        has_roles = op.get_bind().scalar(
            sa.text(
                "select count(*) from pg_roles "
                "where rolname in ('anon', 'authenticated')"
            )
        )
        if has_roles == 2:
            op.execute(
                sa.text(
                    'REVOKE ALL ON TABLE public."family_payment_proofs" '
                    "FROM anon, authenticated"
                )
            )


def downgrade() -> None:
    op.drop_index(
        "family_payment_proofs_status_idx",
        table_name="family_payment_proofs",
    )
    op.drop_index(
        "family_payment_proofs_uploader_idx",
        table_name="family_payment_proofs",
    )
    op.drop_table("family_payment_proofs")
    _replace_families_status_check(OLD_STATUSES)
    op.drop_column("families", "payment_proof_verified_at")
