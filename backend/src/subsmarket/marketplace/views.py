from __future__ import annotations

import uuid
from datetime import datetime
from typing import Protocol
from uuid import UUID

from sqlalchemy import update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from subsmarket.core.database import utcnow
from subsmarket.marketplace.time import as_utc


class _TrackableListing(Protocol):
    id: UUID
    seller_user_id: UUID
    status: str
    expires_at: datetime
    views_count: int


def record_unique_listing_view(
    db: Session,
    *,
    listing: _TrackableListing,
    listing_model: type,
    view_model: type,
    viewer_user_id: UUID,
) -> None:
    """Count one view per buyer on active listings; ignore owner views."""
    if listing.seller_user_id == viewer_user_id:
        return
    now = utcnow()
    if listing.status != "active" or as_utc(listing.expires_at) <= now:
        return

    values = {
        "id": uuid.uuid4(),
        "listing_id": listing.id,
        "viewer_user_id": viewer_user_id,
        "created_at": now,
    }
    dialect = db.get_bind().dialect.name
    if dialect in {"postgresql", "sqlite"}:
        insert_fn = pg_insert if dialect == "postgresql" else sqlite_insert
        stmt = (
            insert_fn(view_model)
            .values(**values)
            .on_conflict_do_nothing(index_elements=["listing_id", "viewer_user_id"])
            .returning(view_model.id)
        )
        inserted = db.scalar(stmt) is not None
    else:
        try:
            with db.begin_nested():
                db.add(view_model(**values))
                db.flush()
            inserted = True
        except IntegrityError:
            inserted = False

    if inserted:
        updated = db.scalar(
            update(listing_model)
            .where(listing_model.id == listing.id)
            .values(views_count=listing_model.views_count + 1)
            .returning(listing_model.views_count)
            .execution_options(synchronize_session=False)
        )
        if updated is not None:
            listing.views_count = int(updated)
