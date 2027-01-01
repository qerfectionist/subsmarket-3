"""Shared marketplace ranking helpers for equal-price tie-breaking."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import Integer, and_, case, cast, func, or_, select

RESPONSIVENESS_LOOKBACK_DAYS = 7
MAX_EXPERIENCE_RATINGS = 20
NEW_SELLER_TRUST_BASELINE = 350


def recent_missed_requests_subquery(
    request_model: Any,
    listing_model: Any,
    *,
    now: datetime,
    ttl_minutes: int,
    lookback_days: int = RESPONSIVENESS_LOOKBACK_DAYS,
):
    """Count recent unanswered/expired buyer requests per seller (7-day window)."""
    lookback_cutoff = now - timedelta(days=lookback_days)
    ttl_cutoff = now - timedelta(minutes=ttl_minutes)
    return (
        select(
            listing_model.seller_user_id.label("seller_user_id"),
            func.count(request_model.id).label("missed_count"),
        )
        .join(listing_model, request_model.listing_id == listing_model.id)
        .where(request_model.created_at >= lookback_cutoff)
        .where(
            or_(
                request_model.status == "expired",
                and_(
                    request_model.status == "pending",
                    request_model.created_at <= ttl_cutoff,
                ),
            )
        )
        .group_by(listing_model.seller_user_id)
        .subquery()
    )


def seller_quality_rank_expr(rating_sq: Any, missed_sq: Any):
    """Integer tie-breaker for equal-price listings: responsiveness -> earned trust.

    - Responsive seller (0 missed in 7d): +1000
    - 1 missed request in 7d: +500
    - 2+ missed requests in 7d: +0
    - Earned trust: round(avg * 100) + min(count, 20) * 5 (105..600),
      or neutral 350 baseline for new sellers with 0 ratings.
    """
    missed = func.coalesce(missed_sq.c.missed_count, 0)
    responsiveness = case(
        (missed == 0, 1000),
        (missed == 1, 500),
        else_=0,
    )
    ratings_count = func.coalesce(rating_sq.c.ratings_count, 0)
    capped_count = case(
        (ratings_count > MAX_EXPERIENCE_RATINGS, MAX_EXPERIENCE_RATINGS),
        else_=ratings_count,
    )
    trust = case(
        (
            ratings_count > 0,
            cast(func.round(rating_sq.c.rating_avg * 100), Integer)
            + capped_count * 5,
        ),
        else_=NEW_SELLER_TRUST_BASELINE,
    )
    return cast(responsiveness + trust, Integer)
