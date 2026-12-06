"""Shorten public_name_pool and long user aliases to <= 10 characters."""

from __future__ import annotations

from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op
from subsmarket.identity.avatars import (
    PUBLIC_NAME_MAX_LENGTH,
    PUBLIC_NAME_POOL_TARGET,
    generate_public_name_candidates,
)

revision = "20261130_0046"
down_revision = "20261127_0045"
branch_labels = None
depends_on = None

PUBLIC_NAME_POOL_TABLE = "public_name_pool"


def upgrade() -> None:
    bind = op.get_bind()
    users = sa.table(
        "users",
        sa.column("id", sa.Uuid()),
        sa.column("public_name", sa.Text()),
    )
    pool = sa.table(
        PUBLIC_NAME_POOL_TABLE,
        sa.column("id", sa.Integer()),
        sa.column("name", sa.Text()),
        sa.column("modifier", sa.Text()),
        sa.column("mascot", sa.Text()),
        sa.column("assigned_user_id", sa.Uuid()),
        sa.column("assigned_at", sa.DateTime(timezone=True)),
    )

    # Remove unassigned >10-char names left over from the earlier 16-char lexicon.
    bind.execute(
        sa.delete(pool)
        .where(pool.c.assigned_user_id.is_(None))
        .where(sa.func.length(pool.c.name) > PUBLIC_NAME_MAX_LENGTH)
    )

    long_user_rows = list(
        bind.execute(
            sa.select(users.c.id, users.c.public_name)
            .where(users.c.public_name.is_not(None))
            .where(sa.func.length(users.c.public_name) > PUBLIC_NAME_MAX_LENGTH)
            .where(~users.c.public_name.like("Участник #%"))
            .order_by(users.c.id.asc())
        ).all()
    )

    free_count = int(
        bind.execute(
            sa.select(sa.func.count(pool.c.id)).where(
                pool.c.assigned_user_id.is_(None)
            )
        ).scalar()
        or 0
    )
    desired_free = PUBLIC_NAME_POOL_TARGET + len(long_user_rows)
    missing = desired_free - free_count
    if missing > 0:
        existing_names = set(bind.execute(sa.select(users.c.public_name)).scalars())
        existing_names.update(bind.execute(sa.select(pool.c.name)).scalars())
        candidates = generate_public_name_candidates(existing_names, limit=missing)
        if len(candidates) != missing:
            raise RuntimeError(
                "Short public name dictionary exhausted: "
                f"needed={missing} available={len(candidates)}"
            )
        op.bulk_insert(
            pool,
            [
                {
                    "name": name,
                    "modifier": modifier,
                    "mascot": mascot,
                    "assigned_user_id": None,
                    "assigned_at": None,
                }
                for name, modifier, mascot in candidates
            ],
        )

    now = datetime.now(UTC)
    for user_id, _old_name in long_user_rows:
        bind.execute(sa.delete(pool).where(pool.c.assigned_user_id == user_id))
        replacement = bind.execute(
            sa.select(pool.c.id, pool.c.name)
            .where(pool.c.assigned_user_id.is_(None))
            .where(sa.func.length(pool.c.name) <= PUBLIC_NAME_MAX_LENGTH)
            .order_by(pool.c.id.asc())
            .limit(1)
        ).one()
        bind.execute(
            pool.update()
            .where(pool.c.id == replacement.id)
            .values(assigned_user_id=user_id, assigned_at=now)
        )
        bind.execute(
            users.update()
            .where(users.c.id == user_id)
            .values(public_name=replacement.name)
        )


def downgrade() -> None:
    # Aliases assigned from the pool remain valid; restoring deleted pool rows
    # with >10-char names is unnecessary and intentionally omitted.
    pass
