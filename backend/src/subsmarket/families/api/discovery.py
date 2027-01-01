from __future__ import annotations

from fastapi import Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from subsmarket.core.database import get_db
from subsmarket.families.api.deps import (
    MAX_CURSOR_LENGTH,
    MAX_PAGE_OFFSET,
    get_current_user,
)
from subsmarket.families.models import Family
from subsmarket.families.schemas import (
    FamilyOut,
    FamilyPageOut,
    FamilyPaymentOut,
    FamilyPaymentPageOut,
    FamilyRequestOut,
    FamilyRequestPageOut,
    FamilyViewOut,
    MyFamilyOut,
    MyFamilyPageOut,
)
from subsmarket.families.service import (
    list_my_families,
    list_my_families_page,
    list_my_join_requests,
    list_my_join_requests_page,
    list_my_payments,
    list_my_payments_page,
    list_searchable_families,
    list_searchable_families_page,
    resolve_family_invite,
    to_family_out,
    to_family_request_out,
    to_payment_out,
)
from subsmarket.identity.models import User
from subsmarket.identity.ratings import get_rating_summaries


def _to_public_family_out(
    family,
    rating_summary: tuple[float, int] | None,
) -> FamilyOut:
    out = to_family_out(family)
    rating_avg, ratings_count = rating_summary if rating_summary else (None, 0)
    out.owner = out.owner.model_copy(
        update={
            "is_trusted_organizer": bool(family.owner.is_trusted_organizer),
            "rating_avg": rating_avg,
            "ratings_count": ratings_count,
        }
    )
    return out


def _enrich_my_families(
    db: Session,
    items: list[MyFamilyOut],
) -> list[MyFamilyOut]:
    if not items:
        return items
    family_ids = [item.family.id for item in items]
    owner_rows = db.execute(
        select(Family.id, Family.owner_user_id, User.is_trusted_organizer)
        .join(User, Family.owner_user_id == User.id)
        .where(Family.id.in_(family_ids))
    ).all()
    owner_by_family_id = {
        family_id: (owner_id, bool(is_trusted))
        for family_id, owner_id, is_trusted in owner_rows
    }
    ratings = get_rating_summaries(
        db, (owner_id for owner_id, _ in owner_by_family_id.values())
    )
    for item in items:
        meta = owner_by_family_id.get(item.family.id)
        if not meta:
            continue
        owner_id, is_trusted = meta
        rating_avg, ratings_count = ratings.get(owner_id, (None, 0))
        item.family.owner = item.family.owner.model_copy(
            update={
                "is_trusted_organizer": is_trusted,
                "rating_avg": rating_avg,
                "ratings_count": ratings_count,
            }
        )
    return items


def get_families(
    family_type: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=MAX_PAGE_OFFSET),
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> list[FamilyOut]:
    items = list_searchable_families(
        db, user, family_type=family_type, limit=limit, offset=offset
    )
    ratings = get_rating_summaries(db, (family.owner_user_id for family in items))
    return [
        _to_public_family_out(family, ratings.get(family.owner_user_id))
        for family in items
    ]


def get_families_page(
    family_type: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    cursor: str | None = Query(
        default=None,
        min_length=1,
        max_length=MAX_CURSOR_LENGTH,
    ),
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyPageOut:
    items, next_cursor = list_searchable_families_page(
        db,
        user,
        family_type=family_type,
        limit=limit,
        cursor=cursor,
    )
    ratings = get_rating_summaries(db, (family.owner_user_id for family in items))
    return FamilyPageOut(
        items=[
            _to_public_family_out(family, ratings.get(family.owner_user_id))
            for family in items
        ],
        next_cursor=next_cursor,
    )


def get_my_families(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=MAX_PAGE_OFFSET),
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> list[MyFamilyOut]:
    items = list_my_families(db, user, limit=limit, offset=offset)
    return _enrich_my_families(db, items)


def get_my_families_page(
    limit: int = Query(default=50, ge=1, le=100),
    cursor: str | None = Query(
        default=None,
        min_length=1,
        max_length=MAX_CURSOR_LENGTH,
    ),
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> MyFamilyPageOut:
    items, next_cursor = list_my_families_page(
        db,
        user,
        limit=limit,
        cursor=cursor,
    )
    return MyFamilyPageOut(
        items=_enrich_my_families(db, items),
        next_cursor=next_cursor,
    )


def get_my_payments(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=MAX_PAGE_OFFSET),
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> list[FamilyPaymentOut]:
    return [
        to_payment_out(item)
        for item in list_my_payments(db, user, limit=limit, offset=offset)
    ]


def get_my_payments_page(
    limit: int = Query(default=50, ge=1, le=100),
    cursor: str | None = Query(
        default=None,
        min_length=1,
        max_length=MAX_CURSOR_LENGTH,
    ),
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyPaymentPageOut:
    items, next_cursor = list_my_payments_page(
        db,
        user,
        limit=limit,
        cursor=cursor,
    )
    return FamilyPaymentPageOut(
        items=[to_payment_out(item) for item in items],
        next_cursor=next_cursor,
    )


def get_family_by_invite_code(
    code: str,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyViewOut:
    return resolve_family_invite(db, user, code)


def get_my_family_requests(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=MAX_PAGE_OFFSET),
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> list[FamilyRequestOut]:
    return [
        to_family_request_out(item)
        for item in list_my_join_requests(db, user, limit=limit, offset=offset)
    ]


def get_my_family_requests_page(
    limit: int = Query(default=50, ge=1, le=100),
    cursor: str | None = Query(
        default=None,
        min_length=1,
        max_length=MAX_CURSOR_LENGTH,
    ),
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyRequestPageOut:
    items, next_cursor = list_my_join_requests_page(
        db,
        user,
        limit=limit,
        cursor=cursor,
    )
    return FamilyRequestPageOut(
        items=[to_family_request_out(item) for item in items],
        next_cursor=next_cursor,
    )
