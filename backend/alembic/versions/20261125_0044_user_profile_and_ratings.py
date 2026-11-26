"""add users.bio and user_ratings table for profile reputation

Revision ID: 20261125_0044
Revises: 20261124_0043
Create Date: 2026-11-25
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "20261125_0044"
down_revision = "20261124_0043"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("bio", sa.Text(), nullable=True))
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.create_check_constraint(
            "users_bio_length_ck",
            "users",
            "bio is null or length(bio) <= 140",
        )
    else:
        with op.batch_alter_table("users") as batch_op:
            batch_op.create_check_constraint(
                "users_bio_length_ck",
                "bio is null or length(bio) <= 140",
            )

    op.create_table(
        "user_ratings",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "rater_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "ratee_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("deal_kind", sa.Text(), nullable=False),
        sa.Column("deal_id", sa.Uuid(), nullable=False),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("score between 1 and 5", name="user_rating_score_ck"),
        sa.CheckConstraint(
            "deal_kind in ('family_member', 'marketplace_gb', 'marketplace_account')",
            name="user_rating_deal_kind_ck",
        ),
        sa.CheckConstraint(
            "rater_user_id <> ratee_user_id",
            name="user_rating_not_self_ck",
        ),
        sa.UniqueConstraint(
            "rater_user_id",
            "deal_kind",
            "deal_id",
            name="user_rating_unique_deal_uq",
        ),
    )
    op.create_index("user_ratings_ratee_idx", "user_ratings", ["ratee_user_id"])

    if bind.dialect.name == "postgresql":
        op.execute(
            sa.text('ALTER TABLE public."user_ratings" ENABLE ROW LEVEL SECURITY')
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
                    'REVOKE ALL ON TABLE public."user_ratings" '
                    "FROM anon, authenticated"
                )
            )


def downgrade() -> None:
    op.drop_index("user_ratings_ratee_idx", table_name="user_ratings")
    op.drop_table("user_ratings")
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.drop_constraint("users_bio_length_ck", "users", type_="check")
    else:
        with op.batch_alter_table("users") as batch_op:
            batch_op.drop_constraint("users_bio_length_ck", type_="check")
    op.drop_column("users", "bio")
