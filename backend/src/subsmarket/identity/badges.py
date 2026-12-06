"""Automatic 5-level merit badge calculation with anti-gaming protections."""

from __future__ import annotations

from datetime import datetime, timedelta
from statistics import median
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from subsmarket.core.database import as_utc, utcnow
from subsmarket.families.models import (
    Family,
    FamilyMember,
    FamilyPayment,
    FamilyRequest,
)
from subsmarket.identity.badge_catalog import (
    DEAL_PRO_MILESTONES,
    DEAL_PRO_MIN_BUYERS_BY_LEVEL,
    EARLY_ADOPTER_DESC,
    FAST_REPLY_MAX_MINUTES,
    FAST_REPLY_MILESTONES,
    FAST_REPLY_MIN_ON_TIME_RATE,
    MULTI_FAMILY_MILESTONES,
    MULTI_FAMILY_MIN_DAYS,
    STEADY_FAMILY_MILESTONES,
    STEADY_FAMILY_PAYMENT_WINDOW_DAYS,
    TOP_RATING_MILESTONES,
    TOP_RATING_MIN_AVG,
    TOP_RATING_MIN_TOTAL,
    badge_description,
    get_early_adopter_cutoff,
    plural_ru,
)
from subsmarket.identity.models import UserRating
from subsmarket.identity.schemas import ProfileMeritBadgeOut
from subsmarket.marketplace.account_models import (
    MarketplaceAccountListing,
    MarketplaceAccountRequest,
)
from subsmarket.marketplace.models import (
    MarketplaceListing,
    MarketplaceListingRequest,
)


def _response_stats_30d(
    db: Session, user_id: UUID, now: datetime
) -> tuple[int, float | None, float]:
    """Return (accepted_count, median_minutes, on_time_rate) over 30 days."""
    cutoff = now - timedelta(days=30)
    accepted_secs: list[float] = []
    responded_total = 0
    expired_count = 0

    def _collect(
        rows: list[tuple[datetime, datetime | None, str]],
        accepted_statuses: tuple[str, ...],
    ) -> None:
        nonlocal responded_total, expired_count
        for created_at, decided_at, status in rows:
            if status == "expired":
                expired_count += 1
            elif decided_at is not None and status in (*accepted_statuses, "rejected"):
                responded_total += 1
                if status in accepted_statuses:
                    delta = (as_utc(decided_at) - as_utc(created_at)).total_seconds()
                    accepted_secs.append(max(0.0, delta))

    fam_rows = list(
        db.execute(
            select(
                FamilyRequest.created_at,
                FamilyRequest.decided_at,
                FamilyRequest.status,
            )
            .join(Family, FamilyRequest.family_id == Family.id)
            .where(Family.owner_user_id == user_id)
            .where(FamilyRequest.created_at >= cutoff)
        ).all()
    )
    gb_rows = list(
        db.execute(
            select(
                MarketplaceListingRequest.created_at,
                MarketplaceListingRequest.decided_at,
                MarketplaceListingRequest.status,
            )
            .join(
                MarketplaceListing,
                MarketplaceListingRequest.listing_id == MarketplaceListing.id,
            )
            .where(MarketplaceListing.seller_user_id == user_id)
            .where(MarketplaceListingRequest.created_at >= cutoff)
        ).all()
    )
    acc_rows = list(
        db.execute(
            select(
                MarketplaceAccountRequest.created_at,
                MarketplaceAccountRequest.decided_at,
                MarketplaceAccountRequest.status,
            )
            .join(
                MarketplaceAccountListing,
                MarketplaceAccountRequest.listing_id == MarketplaceAccountListing.id,
            )
            .where(MarketplaceAccountListing.seller_user_id == user_id)
            .where(MarketplaceAccountRequest.created_at >= cutoff)
        ).all()
    )

    _collect(fam_rows, ("approved",))
    _collect(gb_rows, ("accepted", "closed"))
    _collect(acc_rows, ("accepted", "closed"))

    total_decisions = responded_total + expired_count
    on_time_rate = (responded_total / total_decisions) if total_decisions > 0 else 1.0
    median_minutes = (median(accepted_secs) / 60.0) if accepted_secs else None
    return len(accepted_secs), median_minutes, on_time_rate


def _unique_deal_counterparties(db: Session, user_id: UUID) -> int:
    """Count distinct buyers/members across all completed deals."""
    family_users = db.scalars(
        select(FamilyMember.user_id)
        .join(Family, FamilyMember.family_id == Family.id)
        .where(Family.owner_user_id == user_id)
        .where(Family.status != "rejected")
        .where(FamilyMember.role != "owner")
        .where(FamilyMember.access_confirmed_at.is_not(None))
    ).all()
    gb_buyers = db.scalars(
        select(MarketplaceListingRequest.buyer_user_id)
        .join(
            MarketplaceListing,
            MarketplaceListingRequest.listing_id == MarketplaceListing.id,
        )
        .where(MarketplaceListing.seller_user_id == user_id)
        .where(MarketplaceListingRequest.status == "closed")
        .where(MarketplaceListingRequest.outcome == "sold")
    ).all()
    acc_buyers = db.scalars(
        select(MarketplaceAccountRequest.buyer_user_id)
        .join(
            MarketplaceAccountListing,
            MarketplaceAccountRequest.listing_id == MarketplaceAccountListing.id,
        )
        .where(MarketplaceAccountListing.seller_user_id == user_id)
        .where(MarketplaceAccountRequest.status == "closed")
        .where(MarketplaceAccountRequest.outcome == "sold")
    ).all()
    return len({*family_users, *gb_buyers, *acc_buyers})


def _unique_raters_count(db: Session, user_id: UUID) -> int:
    return int(
        db.scalar(
            select(func.count(func.distinct(UserRating.rater_user_id))).where(
                UserRating.ratee_user_id == user_id
            )
        )
        or 0
    )


def _family_trust_stats(
    db: Session, user_id: UUID, now: datetime
) -> tuple[int, int, int, int]:
    """Return (oldest_active_days, active_45d_count, history_45d_count, issues)."""
    owned_families = list(
        db.scalars(
            select(Family)
            .where(Family.owner_user_id == user_id)
            .where(Family.status.in_(("active", "full", "closing", "closed")))
        ).all()
    )
    active_families = [
        f
        for f in owned_families
        if f.status in ("active", "full") and f.active_members_count > 1
    ]

    recent_paid_family_ids: set[UUID] = set()
    any_paid_family_ids: set[UUID] = set()
    confirmed_member_family_ids: set[UUID] = set()

    if owned_families:
        family_ids = [f.id for f in owned_families]
        payment_cutoff = now - timedelta(days=STEADY_FAMILY_PAYMENT_WINDOW_DAYS)
        paid_rows = list(
            db.execute(
                select(FamilyPayment.family_id, FamilyPayment.confirmed_paid_at)
                .where(FamilyPayment.family_id.in_(family_ids))
                .where(FamilyPayment.status == "paid")
            ).all()
        )
        for fid, paid_at in paid_rows:
            any_paid_family_ids.add(fid)
            if paid_at is not None and as_utc(paid_at) >= as_utc(payment_cutoff):
                recent_paid_family_ids.add(fid)

        confirmed_member_family_ids = set(
            db.scalars(
                select(FamilyMember.family_id)
                .where(FamilyMember.family_id.in_(family_ids))
                .where(FamilyMember.role != "owner")
                .where(FamilyMember.access_confirmed_at.is_not(None))
            ).all()
        )

    qualified_active_days: list[int] = []
    for fam in active_families:
        if (
            fam.payment_proof_verified_at is not None
            or fam.id in recent_paid_family_ids
        ):
            days = max(0, (as_utc(now) - as_utc(fam.created_at)).days)
            qualified_active_days.append(days)

    history_45d_count = 0
    for fam in owned_families:
        has_members = (
            fam.active_members_count > 1 or fam.id in confirmed_member_family_ids
        )
        has_payments = (
            fam.payment_proof_verified_at is not None
            or fam.id in any_paid_family_ids
        )
        if not (has_members and has_payments):
            continue
        end_ts = (
            as_utc(fam.closes_at)
            if fam.status == "closed" and fam.closes_at is not None
            else as_utc(now)
        )
        if (end_ts - as_utc(fam.created_at)).days >= MULTI_FAMILY_MIN_DAYS:
            history_45d_count += 1

    oldest_active_days = max(qualified_active_days, default=0)
    active_45d_count = sum(
        1 for d in qualified_active_days if d >= MULTI_FAMILY_MIN_DAYS
    )

    issues_count = int(
        db.scalar(
            select(func.count(FamilyMember.id))
            .join(Family, FamilyMember.family_id == Family.id)
            .where(Family.owner_user_id == user_id)
            .where(FamilyMember.role != "owner")
            .where(FamilyMember.access_issue_reported_at.is_not(None))
        )
        or 0
    )
    return oldest_active_days, active_45d_count, history_45d_count, issues_count


def _build_fast_reply_badge(
    reply_count: int, median_minutes: float | None, on_time_rate: float
) -> ProfileMeritBadgeOut:
    speed_ok = (
        on_time_rate >= FAST_REPLY_MIN_ON_TIME_RATE
        and median_minutes is not None
        and median_minutes <= FAST_REPLY_MAX_MINUTES
    )
    reached = 0
    if speed_ok and median_minutes is not None:
        for idx, milestone in enumerate(FAST_REPLY_MILESTONES, start=1):
            if reply_count < milestone:
                break
            if idx == 4 and median_minutes > 5.0:
                break
            if idx == 5 and median_minutes > 3.0:
                break
            reached = idx

    if reached >= 1 and median_minutes is not None:
        fast_label = f"~{max(1, round(median_minutes))} мин"
    elif on_time_rate < FAST_REPLY_MIN_ON_TIME_RATE:
        fast_label = f"{round(on_time_rate * 100)}% вовремя"
    elif reply_count >= FAST_REPLY_MILESTONES[0] and median_minutes is not None:
        fast_label = f"~{max(1, round(median_minutes))} мин"
    else:
        fast_label = f"{reply_count} из {FAST_REPLY_MILESTONES[0]} ответов"

    target = FAST_REPLY_MILESTONES[min(4, reached)]
    return ProfileMeritBadgeOut(
        key="fast_reply",
        level=max(1, reached),
        max_level=5,
        title="Быстрый ответ",
        earned=reached >= 1,
        metric_label=fast_label,
        description=badge_description("fast_reply", reached),
        progress_current=min(target, reply_count),
        progress_target=target,
        milestones=list(FAST_REPLY_MILESTONES),
        unit_label="ответов",
    )


def _build_top_rating_badge(
    rating_avg: float | None, ratings_count: int, unique_raters: int
) -> ProfileMeritBadgeOut:
    reached = 0
    if (
        ratings_count >= TOP_RATING_MIN_TOTAL
        and rating_avg is not None
        and rating_avg >= TOP_RATING_MIN_AVG
    ):
        for milestone in TOP_RATING_MILESTONES:
            if unique_raters >= milestone and ratings_count >= max(
                TOP_RATING_MIN_TOTAL, milestone
            ):
                reached += 1

    if (
        ratings_count >= TOP_RATING_MIN_TOTAL
        and unique_raters < TOP_RATING_MILESTONES[0]
    ):
        label = f"{unique_raters} из {TOP_RATING_MILESTONES[0]} авторов"
        cur, target = unique_raters, TOP_RATING_MILESTONES[0]
        unit = "авторов"
    elif ratings_count < TOP_RATING_MIN_TOTAL:
        label = f"{ratings_count} из {TOP_RATING_MIN_TOTAL} отзывов"
        cur, target = ratings_count, TOP_RATING_MIN_TOTAL
        unit = "отзывов"
    elif rating_avg is not None:
        label = f"{rating_avg:.1f} ★"
        target = TOP_RATING_MILESTONES[min(4, reached)]
        cur = min(target, unique_raters)
        unit = "авторов"
    else:
        target = TOP_RATING_MIN_TOTAL
        cur = 0
        label = f"0 из {TOP_RATING_MIN_TOTAL} отзывов"
        unit = "отзывов"

    return ProfileMeritBadgeOut(
        key="top_rating",
        level=max(1, reached),
        max_level=5,
        title="Топ-рейтинг",
        earned=reached >= 1,
        metric_label=label,
        description=badge_description("top_rating", reached),
        progress_current=cur,
        progress_target=target,
        milestones=list(TOP_RATING_MILESTONES),
        unit_label=unit,
    )


def _build_deal_pro_badge(
    completed_deals_count: int, unique_buyers: int
) -> ProfileMeritBadgeOut:
    reached = 0
    for m_deals, m_buyers in zip(
        DEAL_PRO_MILESTONES, DEAL_PRO_MIN_BUYERS_BY_LEVEL, strict=True
    ):
        if completed_deals_count >= m_deals and unique_buyers >= m_buyers:
            reached += 1
        else:
            break

    next_idx = min(4, reached)
    next_deals = DEAL_PRO_MILESTONES[next_idx]
    next_buyers = DEAL_PRO_MIN_BUYERS_BY_LEVEL[next_idx]
    if reached >= 1:
        label = plural_ru(completed_deals_count, "сделка", "сделки", "сделок")
    elif completed_deals_count >= DEAL_PRO_MILESTONES[0]:
        label = f"{unique_buyers} из {DEAL_PRO_MIN_BUYERS_BY_LEVEL[0]} покупателей"
    else:
        label = f"{completed_deals_count} из {DEAL_PRO_MILESTONES[0]} сделок"

    if completed_deals_count >= next_deals and unique_buyers < next_buyers:
        cur, target, unit = unique_buyers, next_buyers, "покупателей"
    else:
        cur = min(next_deals, completed_deals_count)
        target, unit = next_deals, "сделок"

    return ProfileMeritBadgeOut(
        key="deal_pro",
        level=max(1, reached),
        max_level=5,
        title="10+ сделок",
        earned=reached >= 1,
        metric_label=label,
        description=badge_description("deal_pro", reached),
        progress_current=cur,
        progress_target=target,
        milestones=list(DEAL_PRO_MILESTONES),
        unit_label=unit,
    )


def _build_steady_family_badge(
    oldest_days: int, issues_count: int
) -> ProfileMeritBadgeOut:
    clean_days = 0 if issues_count > 0 else oldest_days
    reached = sum(1 for m in STEADY_FAMILY_MILESTONES if clean_days >= m)
    title = "Проверено временем" if reached >= 2 else "Надёжная семья"
    next_target = STEADY_FAMILY_MILESTONES[min(4, reached)]

    if issues_count > 0:
        label = "Нужен стабильный доступ"
    elif clean_days >= STEADY_FAMILY_MILESTONES[1]:
        label = f"{max(3, clean_days // 30)} мес."
    elif clean_days >= STEADY_FAMILY_MILESTONES[0]:
        label = f"{clean_days} дн."
    else:
        label = f"{clean_days} из {STEADY_FAMILY_MILESTONES[0]} дней"

    return ProfileMeritBadgeOut(
        key="steady_family",
        level=max(1, reached),
        max_level=5,
        title=title,
        earned=reached >= 1,
        metric_label=label,
        description=badge_description("steady_family", reached),
        progress_current=min(next_target, clean_days),
        progress_target=next_target,
        milestones=list(STEADY_FAMILY_MILESTONES),
        unit_label="дней",
    )


def _build_multi_family_badge(
    active_45d: int, history_45d: int, issues_count: int
) -> ProfileMeritBadgeOut:
    if issues_count > 0:
        reached = 0
        label = "Нужен стабильный доступ"
        cur, target = 0, MULTI_FAMILY_MILESTONES[0]
    else:
        lv1_ok = active_45d >= 2 or history_45d >= 4
        reached = 1 if lv1_ok else 0
        for milestone in MULTI_FAMILY_MILESTONES[1:]:
            if history_45d >= milestone:
                reached += 1
            else:
                break

        best_count = max(active_45d, history_45d)
        if reached >= 1:
            shown = history_45d if reached >= 2 or history_45d >= 4 else active_45d
            label = plural_ru(shown, "семья", "семьи", "семей")
        else:
            label = f"{active_45d} из {MULTI_FAMILY_MILESTONES[0]} семей"
        target = MULTI_FAMILY_MILESTONES[min(4, reached)]
        cur = min(target, active_45d if reached == 0 else best_count)

    return ProfileMeritBadgeOut(
        key="multi_family",
        level=max(1, reached),
        max_level=5,
        title="Надёжный семьянин",
        earned=reached >= 1,
        metric_label=label,
        description=badge_description("multi_family", reached),
        progress_current=cur,
        progress_target=target,
        milestones=list(MULTI_FAMILY_MILESTONES),
        unit_label="семей",
    )


def compute_merit_badges(
    db: Session,
    user_id: UUID,
    *,
    user_created_at: datetime | None = None,
    rating_avg: float | None,
    ratings_count: int,
    completed_deals_count: int,
) -> tuple[list[ProfileMeritBadgeOut], int | None]:
    """Build 5-level merit badges and 30d median response time."""
    now = utcnow()
    reply_count, median_minutes, on_time_rate = _response_stats_30d(db, user_id, now)
    unique_buyers = (
        _unique_deal_counterparties(db, user_id) if completed_deals_count > 0 else 0
    )
    unique_raters = _unique_raters_count(db, user_id) if ratings_count > 0 else 0
    oldest_days, active_45d, history_45d, issues_count = _family_trust_stats(
        db, user_id, now
    )

    badges: list[ProfileMeritBadgeOut] = []
    if (
        user_created_at is not None
        and as_utc(user_created_at) <= get_early_adopter_cutoff()
    ):
        badges.append(
            ProfileMeritBadgeOut(
                key="early_adopter",
                level=1,
                max_level=1,
                title="Один из первых",
                earned=True,
                metric_label="С запуска",
                description=EARLY_ADOPTER_DESC,
                progress_current=1,
                progress_target=1,
                milestones=[],
                unit_label="",
            )
        )

    badges.extend(
        [
            _build_fast_reply_badge(reply_count, median_minutes, on_time_rate),
            _build_top_rating_badge(rating_avg, ratings_count, unique_raters),
            _build_deal_pro_badge(completed_deals_count, unique_buyers),
            _build_steady_family_badge(oldest_days, issues_count),
            _build_multi_family_badge(active_45d, history_45d, issues_count),
        ]
    )
    rounded_median = (
        max(1, round(median_minutes)) if median_minutes is not None else None
    )
    return badges, rounded_median
