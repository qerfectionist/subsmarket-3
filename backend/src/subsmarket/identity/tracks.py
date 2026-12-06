"""Owner-only seller and family organizer progress tracks built from real DB facts."""

from __future__ import annotations

from datetime import datetime, timedelta
from statistics import median
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from subsmarket.core.database import as_utc, utcnow
from subsmarket.families.models import Family, FamilyMember, FamilyPayment
from subsmarket.identity.badge_catalog import STEADY_FAMILY_MILESTONES, plural_ru
from subsmarket.identity.schemas import ProfileTrackOut, ProfileTrackStatRowOut
from subsmarket.marketplace.account_models import (
    MarketplaceAccountListing,
    MarketplaceAccountRequest,
)
from subsmarket.marketplace.models import (
    MarketplaceListing,
    MarketplaceListingRequest,
)

SELLER_TRACK_MILESTONES = (3, 10, 25, 60, 120)


def _milestone_level(value: int, milestones: tuple[int, ...]) -> tuple[int, int]:
    """Return (level 1..5, next_target) for a numeric progression track."""
    reached = sum(1 for threshold in milestones if value >= threshold)
    level = max(1, min(5, reached + (0 if reached == len(milestones) else 1)))
    if reached >= len(milestones):
        return 5, milestones[-1]
    return level, milestones[reached]


def _marketplace_seller_stats(
    db: Session, user_id: UUID, now: datetime
) -> tuple[int, int, float | None, float]:
    cutoff = now - timedelta(days=30)

    gb_sold = db.scalars(
        select(MarketplaceListingRequest.buyer_user_id)
        .join(
            MarketplaceListing,
            MarketplaceListingRequest.listing_id == MarketplaceListing.id,
        )
        .where(MarketplaceListing.seller_user_id == user_id)
        .where(MarketplaceListingRequest.status == "closed")
        .where(MarketplaceListingRequest.outcome == "sold")
    ).all()
    acc_sold = db.scalars(
        select(MarketplaceAccountRequest.buyer_user_id)
        .join(
            MarketplaceAccountListing,
            MarketplaceAccountRequest.listing_id == MarketplaceAccountListing.id,
        )
        .where(MarketplaceAccountListing.seller_user_id == user_id)
        .where(MarketplaceAccountRequest.status == "closed")
        .where(MarketplaceAccountRequest.outcome == "sold")
    ).all()

    buyer_counts: dict[UUID, int] = {}
    for buyer_id in [*gb_sold, *acc_sold]:
        buyer_counts[buyer_id] = buyer_counts.get(buyer_id, 0) + 1
    total_sold = len(gb_sold) + len(acc_sold)
    repeat_buyers = sum(1 for cnt in buyer_counts.values() if cnt >= 2)

    gb_resp = list(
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
    acc_resp = list(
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

    accepted_secs: list[float] = []
    responded = 0
    expired = 0
    for created_at, decided_at, status in [*gb_resp, *acc_resp]:
        if status == "expired":
            expired += 1
        elif decided_at is not None and status in ("accepted", "closed", "rejected"):
            responded += 1
            if status in ("accepted", "closed"):
                delta = (as_utc(decided_at) - as_utc(created_at)).total_seconds()
                accepted_secs.append(max(0.0, delta))

    total_resp = responded + expired
    on_time_rate = (responded / total_resp) if total_resp > 0 else 1.0
    median_mins = (median(accepted_secs) / 60.0) if accepted_secs else None
    return total_sold, repeat_buyers, median_mins, on_time_rate


def _family_organizer_stats(
    db: Session, user_id: UUID, now: datetime
) -> tuple[int, int, int, int]:
    total_members = int(
        db.scalar(
            select(func.count(FamilyMember.id))
            .join(Family, FamilyMember.family_id == Family.id)
            .where(Family.owner_user_id == user_id)
            .where(Family.status != "rejected")
            .where(FamilyMember.role != "owner")
        )
        or 0
    )
    confirmed_members = int(
        db.scalar(
            select(func.count(FamilyMember.id))
            .join(Family, FamilyMember.family_id == Family.id)
            .where(Family.owner_user_id == user_id)
            .where(Family.status != "rejected")
            .where(FamilyMember.role != "owner")
            .where(FamilyMember.access_confirmed_at.is_not(None))
        )
        or 0
    )

    paid_rows = list(
        db.execute(
            select(
                FamilyPayment.status,
                FamilyPayment.due_at,
                FamilyPayment.confirmed_paid_at,
            )
            .join(Family, FamilyPayment.family_id == Family.id)
            .where(Family.owner_user_id == user_id)
            .where(Family.status != "rejected")
        ).all()
    )
    settled = [r for r in paid_rows if r[0] in ("paid", "overdue")]
    on_time_paid = sum(
        1
        for status, due_at, paid_at in settled
        if status == "paid"
        and (paid_at is None or as_utc(paid_at) <= as_utc(due_at) + timedelta(days=2))
    )
    on_time_pay_pct = (
        round((on_time_paid / len(settled)) * 100) if settled else 100
    )
    confirm_pct = (
        round((confirmed_members / total_members) * 100) if total_members > 0 else 100
    )

    active_families = list(
        db.scalars(
            select(Family.created_at)
            .where(Family.owner_user_id == user_id)
            .where(Family.status.in_(("active", "full")))
            .where(Family.active_members_count > 1)
        ).all()
    )
    oldest_days = max(
        (
            max(0, (as_utc(now) - as_utc(created_at)).days)
            for created_at in active_families
        ),
        default=0,
    )
    return confirmed_members, confirm_pct, on_time_pay_pct, oldest_days


def compute_personal_tracks(db: Session, user_id: UUID) -> list[ProfileTrackOut]:
    """Build private owner-only Seller and Family Organizer mastery tracks."""
    now = utcnow()
    mp_sold, repeat_buyers, mp_median, mp_on_time = _marketplace_seller_stats(
        db, user_id, now
    )
    seller_lv, seller_target = _milestone_level(mp_sold, SELLER_TRACK_MILESTONES)
    seller_remaining = max(0, seller_target - mp_sold)
    seller_status = (
        f"{round(mp_on_time * 100)}% вовремя"
        if mp_median is not None
        else (
            plural_ru(mp_sold, "продажа", "продажи", "продаж")
            if mp_sold > 0
            else "Старт"
        )
    )
    if mp_sold >= SELLER_TRACK_MILESTONES[-1]:
        seller_hint = "Все уровни открыты — поддерживайте высокую скорость ответов."
    else:
        rem_label = plural_ru(seller_remaining, "продажа", "продажи", "продаж")
        seller_hint = (
            f"Ещё {rem_label} ГБ или аккаунтов до следующего уровня."
        )
    median_str = (
        f"~{max(1, round(mp_median))} мин" if mp_median is not None else "—"
    )
    seller_track = ProfileTrackOut(
        key="seller",
        title="ГБ и аккаунты",
        level=seller_lv,
        max_level=5,
        status_label=seller_status,
        progress_current=min(seller_target, mp_sold),
        progress_target=seller_target,
        next_hint=seller_hint,
        rows=[
            ProfileTrackStatRowOut(label="Продаж завершено", value=str(mp_sold)),
            ProfileTrackStatRowOut(label="Обычное время ответа", value=median_str),
            ProfileTrackStatRowOut(
                label="Ответов вовремя", value=f"{round(mp_on_time * 100)}%"
            ),
            ProfileTrackStatRowOut(
                label="Купили повторно",
                value=plural_ru(repeat_buyers, "человек", "человека", "человек"),
            ),
        ],
    )

    confirmed, confirm_pct, pay_pct, oldest_days = _family_organizer_stats(
        db, user_id, now
    )
    fam_lv, fam_target = _milestone_level(oldest_days, STEADY_FAMILY_MILESTONES)
    fam_remaining = max(0, fam_target - oldest_days)
    fam_status = f"{confirm_pct}% доступ" if confirmed > 0 else "Старт"
    if oldest_days >= STEADY_FAMILY_MILESTONES[-1]:
        fam_hint = "Максимальный уровень открыт — семьи работают стабильно весь год."
    else:
        days_rem = plural_ru(fam_remaining, "день", "дня", "дней")
        fam_hint = f"Ещё {days_rem} стабильной работы семьи до следующего уровня."
    family_track = ProfileTrackOut(
        key="family",
        title="Семьи",
        level=fam_lv,
        max_level=5,
        status_label=fam_status,
        progress_current=min(fam_target, oldest_days),
        progress_target=fam_target,
        next_hint=fam_hint,
        rows=[
            ProfileTrackStatRowOut(
                label="Участников с доступом", value=str(confirmed)
            ),
            ProfileTrackStatRowOut(
                label="Подтверждают доступ",
                value=f"{confirm_pct}%" if confirmed > 0 else "—",
            ),
            ProfileTrackStatRowOut(
                label="Оплат без задержек", value=f"{pay_pct}%"
            ),
            ProfileTrackStatRowOut(
                label="Возраст старшей семьи", value=f"{oldest_days} дн."
            ),
        ],
    )
    return [seller_track, family_track]
