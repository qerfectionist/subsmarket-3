from __future__ import annotations

from datetime import timedelta
from decimal import Decimal
from statistics import median
from typing import Literal
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, joinedload

from subsmarket.core.config import settings
from subsmarket.core.database import utcnow
from subsmarket.identity.models import User
from subsmarket.identity.ratings import format_rating_summary, rating_summary_subquery
from subsmarket.marketplace.account_models import (
    MarketplaceAccountListing,
    MarketplaceAccountRequest,
)
from subsmarket.marketplace.models import (
    MarketplaceListing,
    MarketplaceListingRequest,
    MarketplaceListingView,
    MarketplaceOperator,
)
from subsmarket.marketplace.operators import operator_is_open, operator_open_clause
from subsmarket.marketplace.owners import to_marketplace_listing_owner
from subsmarket.marketplace.pagination import (
    cursor_datetime,
    cursor_int,
    cursor_uuid,
    decode_cursor,
    encode_cursor,
)
from subsmarket.marketplace.ranking import (
    recent_missed_requests_subquery,
    seller_quality_rank_expr,
)
from subsmarket.marketplace.schemas import (
    MarketplaceActionSummaryOut,
    MarketplaceListingOut,
    MarketplaceListingRequestOut,
    MarketplaceOperatorOut,
    MarketplacePriceInsightOut,
)
from subsmarket.marketplace.time import as_utc
from subsmarket.marketplace.views import record_unique_listing_view

ListingSort = Literal["recent", "price_asc", "price_desc"]
RequestRole = Literal["buyer", "seller"]


def list_active_operators(db: Session) -> list[MarketplaceOperatorOut]:
    operators = db.scalars(
        select(MarketplaceOperator)
        .where(operator_open_clause())
        .order_by(MarketplaceOperator.name.asc())
    ).all()
    return [MarketplaceOperatorOut.model_validate(item) for item in operators]


def get_listing_view(
    db: Session, user: User, listing_id: UUID
) -> MarketplaceListingOut:
    listing = db.scalar(
        select(MarketplaceListing)
        .options(
            joinedload(MarketplaceListing.operator),
            joinedload(MarketplaceListing.seller),
        )
        .where(MarketplaceListing.id == listing_id)
    )
    now = utcnow()
    if listing is None or (
        listing.seller_user_id != user.id
        and (listing.status != "active" or as_utc(listing.expires_at) <= now)
    ):
        raise HTTPException(status_code=404, detail="MARKETPLACE_LISTING_NOT_FOUND")
    record_unique_listing_view(
        db,
        listing=listing,
        listing_model=MarketplaceListing,
        view_model=MarketplaceListingView,
        viewer_user_id=user.id,
    )
    return to_listing_out(listing, user.id)


def list_marketplace_listings_page(
    db: Session,
    user: User,
    *,
    operator_slug: str | None,
    sort: ListingSort,
    limit: int,
    cursor: str | None,
) -> tuple[list[MarketplaceListingOut], str | None]:
    now = utcnow()
    rating_sq = rating_summary_subquery()
    missed_sq = recent_missed_requests_subquery(
        MarketplaceListingRequest,
        MarketplaceListing,
        now=now,
        ttl_minutes=settings.marketplace_gb_request_ttl_minutes,
    )
    quality_expr = seller_quality_rank_expr(rating_sq, missed_sq)
    stmt = (
        select(
            MarketplaceListing,
            rating_sq.c.rating_avg,
            rating_sq.c.ratings_count,
            quality_expr.label("quality_rank"),
        )
        .join(MarketplaceOperator)
        .outerjoin(
            rating_sq,
            rating_sq.c.ratee_user_id == MarketplaceListing.seller_user_id,
        )
        .outerjoin(
            missed_sq,
            missed_sq.c.seller_user_id == MarketplaceListing.seller_user_id,
        )
        .options(
            joinedload(MarketplaceListing.operator),
            joinedload(MarketplaceListing.seller),
        )
        .where(MarketplaceListing.listing_type == "mobile_data")
        .where(MarketplaceListing.status == "active")
        .where(MarketplaceListing.expires_at > now)
        .where(operator_open_clause())
    )
    if operator_slug:
        stmt = stmt.where(MarketplaceOperator.slug == operator_slug)
    stmt = _apply_listing_cursor(stmt, sort, cursor, quality_expr)
    stmt = _apply_listing_order(stmt, sort, quality_expr).limit(limit + 1)
    rows = list(db.execute(stmt).unique().all())
    has_more = len(rows) > limit
    rows = rows[:limit]
    next_cursor = (
        _listing_cursor(rows[-1][0], sort, quality_rank=int(rows[-1][3]))
        if has_more and rows
        else None
    )
    return [
        to_listing_out(
            item,
            user.id,
            rating_summary=format_rating_summary(avg_val, count_val),
        )
        for item, avg_val, count_val, _quality_rank in rows
    ], next_cursor


def get_marketplace_price_insight(
    db: Session,
    user: User,
    *,
    operator_slug: str,
) -> MarketplacePriceInsightOut:
    now = utcnow()
    prices_stmt = (
        select(MarketplaceListing.price_per_gb_kzt.label("price"))
        .join(MarketplaceOperator)
        .where(MarketplaceListing.listing_type == "mobile_data")
        .where(MarketplaceListing.status == "active")
        .where(MarketplaceListing.expires_at > now)
        .where(MarketplaceOperator.slug == operator_slug)
        .where(operator_open_clause())
        .where(MarketplaceListing.seller_user_id != user.id)
    )
    if db.get_bind().dialect.name == "postgresql":
        prices = prices_stmt.subquery()
        sample_size, median_price, minimum_price, maximum_price = db.execute(
            select(
                func.count(prices.c.price),
                func.percentile_cont(0.5).within_group(prices.c.price.asc()),
                func.percentile_disc(0.25).within_group(prices.c.price.asc()),
                func.percentile_disc(0.75).within_group(prices.c.price.asc()),
            ).select_from(prices)
        ).one()
        if sample_size < 5:
            return MarketplacePriceInsightOut(
                operator_slug=operator_slug,
                sample_size=sample_size,
            )
        return MarketplacePriceInsightOut(
            operator_slug=operator_slug,
            sample_size=sample_size,
            median_price_per_gb_kzt=round(median_price),
            typical_min_price_per_gb_kzt=minimum_price,
            typical_max_price_per_gb_kzt=maximum_price,
        )

    prices = list(db.scalars(prices_stmt.order_by("price")).all())
    sample_size = len(prices)
    if sample_size < 5:
        return MarketplacePriceInsightOut(
            operator_slug=operator_slug,
            sample_size=sample_size,
        )
    return MarketplacePriceInsightOut(
        operator_slug=operator_slug,
        sample_size=sample_size,
        median_price_per_gb_kzt=round(median(prices)),
        typical_min_price_per_gb_kzt=prices[(sample_size - 1) // 4],
        typical_max_price_per_gb_kzt=prices[(3 * (sample_size - 1)) // 4],
    )


def list_my_marketplace_listings(
    db: Session,
    user: User,
    *,
    limit: int,
    cursor: str | None,
) -> tuple[list[MarketplaceListingOut], str | None]:
    stmt = (
        select(MarketplaceListing)
        .options(
            joinedload(MarketplaceListing.operator),
            joinedload(MarketplaceListing.seller),
        )
        .where(MarketplaceListing.seller_user_id == user.id)
    )
    if cursor:
        payload = decode_cursor(cursor)
        updated_at = cursor_datetime(payload, "updated_at")
        listing_id = cursor_uuid(payload)
        stmt = stmt.where(
            or_(
                MarketplaceListing.updated_at < updated_at,
                and_(
                    MarketplaceListing.updated_at == updated_at,
                    MarketplaceListing.id < listing_id,
                ),
            )
        )
    rows = list(
        db.scalars(
            stmt.order_by(
                MarketplaceListing.updated_at.desc(),
                MarketplaceListing.id.desc(),
            ).limit(limit + 1)
        )
        .unique()
        .all()
    )
    has_more = len(rows) > limit
    rows = rows[:limit]
    next_cursor = None
    if has_more and rows:
        last = rows[-1]
        next_cursor = encode_cursor(
            {"updated_at": last.updated_at.isoformat(), "id": str(last.id)}
        )
    return [to_listing_out(item, user.id) for item in rows], next_cursor


def list_my_marketplace_requests_page(
    db: Session,
    user: User,
    *,
    role: RequestRole,
    limit: int,
    cursor: str | None,
) -> tuple[list[MarketplaceListingRequestOut], str | None]:
    stmt = (
        select(MarketplaceListingRequest)
        .join(MarketplaceListing)
        .options(
            joinedload(MarketplaceListingRequest.listing).joinedload(
                MarketplaceListing.seller
            ),
            joinedload(MarketplaceListingRequest.buyer),
        )
    )
    if role == "buyer":
        stmt = stmt.where(MarketplaceListingRequest.buyer_user_id == user.id)
    else:
        stmt = stmt.where(MarketplaceListing.seller_user_id == user.id)
    if cursor:
        payload = decode_cursor(cursor)
        created_at = cursor_datetime(payload, "created_at")
        request_id = cursor_uuid(payload)
        stmt = stmt.where(
            or_(
                MarketplaceListingRequest.created_at < created_at,
                and_(
                    MarketplaceListingRequest.created_at == created_at,
                    MarketplaceListingRequest.id < request_id,
                ),
            )
        )
    rows = list(
        db.scalars(
            stmt.order_by(
                MarketplaceListingRequest.created_at.desc(),
                MarketplaceListingRequest.id.desc(),
            ).limit(limit + 1)
        )
        .unique()
        .all()
    )
    has_more = len(rows) > limit
    rows = rows[:limit]
    next_cursor = None
    if has_more and rows:
        last = rows[-1]
        next_cursor = encode_cursor(
            {"created_at": last.created_at.isoformat(), "id": str(last.id)}
        )
    return [to_request_out(item, user) for item in rows], next_cursor


def get_marketplace_action_summary(
    db: Session,
    user: User,
) -> MarketplaceActionSummaryOut:
    now = utcnow()
    gb_cutoff = now - timedelta(minutes=settings.marketplace_gb_request_ttl_minutes)
    account_cutoff = now - timedelta(
        minutes=settings.marketplace_account_request_ttl_minutes
    )
    pending_sales_count, accepted_sales_count, accepted_purchase_count = db.execute(
        select(
            func.count(MarketplaceListingRequest.id).filter(
                and_(
                    MarketplaceListing.seller_user_id == user.id,
                    MarketplaceListingRequest.status == "pending",
                    MarketplaceListingRequest.created_at > gb_cutoff,
                )
            ),
            func.count(MarketplaceListingRequest.id).filter(
                and_(
                    MarketplaceListing.seller_user_id == user.id,
                    MarketplaceListingRequest.status == "accepted",
                )
            ),
            func.count(MarketplaceListingRequest.id).filter(
                and_(
                    MarketplaceListingRequest.buyer_user_id == user.id,
                    MarketplaceListingRequest.status == "accepted",
                )
            ),
        )
        .select_from(MarketplaceListingRequest)
        .join(MarketplaceListing)
    ).one()
    (
        pending_account_sales_count,
        accepted_account_sales_count,
        accepted_account_purchase_count,
    ) = db.execute(
        select(
            func.count(MarketplaceAccountRequest.id).filter(
                and_(
                    MarketplaceAccountListing.seller_user_id == user.id,
                    MarketplaceAccountRequest.status == "pending",
                    MarketplaceAccountRequest.created_at > account_cutoff,
                )
            ),
            func.count(MarketplaceAccountRequest.id).filter(
                and_(
                    MarketplaceAccountListing.seller_user_id == user.id,
                    MarketplaceAccountRequest.status == "accepted",
                )
            ),
            func.count(MarketplaceAccountRequest.id).filter(
                and_(
                    MarketplaceAccountRequest.buyer_user_id == user.id,
                    MarketplaceAccountRequest.status == "accepted",
                )
            ),
        )
        .select_from(MarketplaceAccountRequest)
        .join(MarketplaceAccountListing)
    ).one()
    return MarketplaceActionSummaryOut(
        pending_sales_requests=pending_sales_count,
        accepted_sales_requests=accepted_sales_count,
        accepted_purchase_requests=accepted_purchase_count,
        pending_account_sales_requests=pending_account_sales_count,
        accepted_account_sales_requests=accepted_account_sales_count,
        accepted_account_purchase_requests=accepted_account_purchase_count,
    )


def to_listing_out(
    listing: MarketplaceListing,
    user_id: UUID,
    *,
    rating_summary: tuple[float, int] | None = None,
) -> MarketplaceListingOut:
    renew_available_at = None
    can_renew = False
    if listing.status != "archived":
        renew_available_at = as_utc(listing.expires_at) - timedelta(
            days=settings.marketplace_listing_expiry_reminder_days
        )
        can_renew = operator_is_open(listing.operator) and (
            listing.status == "expired" or utcnow() >= renew_available_at
        )
    return MarketplaceListingOut(
        id=listing.id,
        listing_type="mobile_data",
        operator=MarketplaceOperatorOut.model_validate(listing.operator),
        owner=to_marketplace_listing_owner(
            listing.seller, rating_summary=rating_summary
        ),
        sale_mode=listing.sale_mode,
        price_per_gb_kzt=listing.price_per_gb_kzt,
        bundle_price_kzt=listing.bundle_price_kzt,
        max_gb=listing.max_gb,
        description=listing.description,
        status=listing.status,
        is_owner=listing.seller_user_id == user_id,
        views_count=(
            listing.views_count if listing.seller_user_id == user_id else 0
        ),
        can_renew=can_renew,
        renew_available_at=renew_available_at,
        expires_at=listing.expires_at,
        published_at=listing.published_at,
        created_at=listing.created_at,
        updated_at=listing.updated_at,
    )


def to_request_out(
    request: MarketplaceListingRequest,
    user: User,
) -> MarketplaceListingRequestOut:
    listing = request.listing
    is_seller = listing.seller_user_id == user.id
    role: RequestRole = "seller" if is_seller else "buyer"
    counterparty = request.buyer if is_seller else listing.seller
    expose_contact = request.status in {"accepted", "closed"}
    username = counterparty.username if expose_contact else None
    telegram_url = (
        f"https://t.me/{username}"
        if username and request.status == "accepted"
        else None
    )
    telegram_draft = None
    if is_seller and username and request.status == "accepted":
        amount = _format_amount(request.amount_gb_snapshot)
        telegram_draft = (
            f"Здравствуйте! Вы оставили заявку на покупку {amount} ГБ "
            f"{request.operator_name_snapshot} в SubsMarket."
        )

    expires_at = as_utc(request.created_at) + timedelta(
        minutes=settings.marketplace_gb_request_ttl_minutes
    )
    effective_status = (
        "expired"
        if request.status == "pending" and expires_at <= utcnow()
        else request.status
    )

    reminder_available_at = None
    can_remind = False
    if effective_status == "pending" and not is_seller:
        reminder_available_at = as_utc(request.created_at) + timedelta(
            seconds=settings.marketplace_request_reminder_delay_seconds
        )
        cooldown_at = (
            as_utc(request.last_reminded_at)
            + timedelta(seconds=settings.marketplace_request_reminder_cooldown_seconds)
            if request.last_reminded_at
            else reminder_available_at
        )
        can_remind = utcnow() >= max(reminder_available_at, cooldown_at)

    return MarketplaceListingRequestOut(
        id=request.id,
        listing_id=request.listing_id,
        role=role,
        status=effective_status,
        operator_slug=request.operator_slug_snapshot,
        operator_name=request.operator_name_snapshot,
        amount_gb=request.amount_gb_snapshot,
        price_per_gb_kzt=request.price_per_gb_kzt_snapshot,
        total_price_kzt=request.total_price_kzt_snapshot,
        outcome=request.outcome,
        reason=request.reason,
        counterparty_username=username,
        telegram_url=telegram_url,
        telegram_draft=telegram_draft,
        can_remind=can_remind,
        reminder_available_at=reminder_available_at,
        expires_at=expires_at,
        created_at=request.created_at,
        decided_at=request.decided_at,
        cancelled_at=request.cancelled_at,
        closed_at=request.closed_at,
    )


def _apply_listing_cursor(stmt, sort: ListingSort, cursor: str | None, quality_expr):
    if not cursor:
        return stmt
    payload = decode_cursor(cursor)
    if payload.get("sort") != sort:
        raise HTTPException(status_code=400, detail="CURSOR_SORT_MISMATCH")
    listing_id = cursor_uuid(payload)
    if sort == "recent":
        value = cursor_datetime(payload, "value")
        column = MarketplaceListing.published_at
        return stmt.where(
            or_(
                column < value,
                and_(column == value, MarketplaceListing.id < listing_id),
            )
        )
    if sort.startswith("price_"):
        value = cursor_int(payload, "value")
        column = MarketplaceListing.price_per_gb_kzt
    ascending = sort.endswith("_asc")
    comparator = column > value if ascending else column < value
    published_at = cursor_datetime(payload, "published_at")
    published_tie = or_(
        MarketplaceListing.published_at < published_at,
        and_(
            MarketplaceListing.published_at == published_at,
            MarketplaceListing.id < listing_id,
        ),
    )
    if "quality" in payload:
        quality_val = cursor_int(payload, "quality")
        equal_price_clause = or_(
            quality_expr < quality_val,
            and_(quality_expr == quality_val, published_tie),
        )
    else:
        equal_price_clause = published_tie
    return stmt.where(
        or_(
            comparator,
            and_(column == value, equal_price_clause),
        )
    )


def _apply_listing_order(stmt, sort: ListingSort, quality_expr):
    if sort == "recent":
        return stmt.order_by(
            MarketplaceListing.published_at.desc(),
            MarketplaceListing.id.desc(),
        )
    if sort == "price_asc":
        return stmt.order_by(
            MarketplaceListing.price_per_gb_kzt.asc(),
            quality_expr.desc(),
            MarketplaceListing.published_at.desc(),
            MarketplaceListing.id.desc(),
        )
    if sort == "price_desc":
        return stmt.order_by(
            MarketplaceListing.price_per_gb_kzt.desc(),
            quality_expr.desc(),
            MarketplaceListing.published_at.desc(),
            MarketplaceListing.id.desc(),
        )
    raise ValueError(f"Unsupported marketplace sort: {sort}")


def _listing_cursor(
    listing: MarketplaceListing,
    sort: ListingSort,
    *,
    quality_rank: int | None = None,
) -> str:
    if sort == "recent":
        value: object = listing.published_at.isoformat()
    else:
        value = listing.price_per_gb_kzt
    payload: dict[str, object] = {
        "sort": sort,
        "value": value,
        "id": str(listing.id),
    }
    if sort != "recent":
        payload["published_at"] = listing.published_at.isoformat()
        if quality_rank is not None:
            payload["quality"] = quality_rank
    return encode_cursor(payload)


def _format_amount(value: Decimal) -> str:
    return format(value.normalize(), "f")
