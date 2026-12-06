"""Batched and single-query rating summaries for public offer owners."""

from __future__ import annotations

from collections.abc import Iterable
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from subsmarket.families.models import Family, FamilyMember
from subsmarket.identity.avatars import default_avatar_name
from subsmarket.identity.models import User, UserRating
from subsmarket.identity.schemas import PendingRatingPromptOut
from subsmarket.marketplace.account_models import (
    MarketplaceAccountListing,
    MarketplaceAccountRequest,
)
from subsmarket.marketplace.models import (
    MarketplaceListing,
    MarketplaceListingRequest,
)


def rating_summary_subquery():
    """Grouped user_ratings subquery for single-SELECT LEFT JOINs."""
    return (
        select(
            UserRating.ratee_user_id.label("ratee_user_id"),
            func.avg(UserRating.score).label("rating_avg"),
            func.count(UserRating.id).label("ratings_count"),
        )
        .group_by(UserRating.ratee_user_id)
        .subquery()
    )


def format_rating_summary(
    avg_val: object, count_val: object
) -> tuple[float, int] | None:
    count = int(count_val or 0)
    if avg_val is None or count <= 0:
        return None
    return round(float(avg_val), 1), count


def get_rating_summaries(
    db: Session, user_ids: Iterable[UUID]
) -> dict[UUID, tuple[float, int]]:
    """Return {user_id: (avg, count)} for users with at least one rating."""
    ids = list(dict.fromkeys(user_ids))
    if not ids:
        return {}
    rows = db.execute(
        select(
            UserRating.ratee_user_id,
            func.avg(UserRating.score),
            func.count(UserRating.id),
        )
        .where(UserRating.ratee_user_id.in_(ids))
        .group_by(UserRating.ratee_user_id)
    ).all()
    summaries: dict[UUID, tuple[float, int]] = {}
    for ratee_id, avg_val, count_val in rows:
        formatted = format_rating_summary(avg_val, count_val)
        if formatted is not None:
            summaries[ratee_id] = formatted
    return summaries


def list_my_pending_ratings(
    db: Session,
    viewer: User,
) -> list[PendingRatingPromptOut]:
    """Return unrated completed deals where viewer was the buyer/member."""
    rated_keys = set(
        db.execute(
            select(UserRating.deal_kind, UserRating.deal_id).where(
                UserRating.rater_user_id == viewer.id
            )
        ).all()
    )

    family_memberships = [
        m
        for m in db.scalars(
            select(FamilyMember)
            .join(Family, FamilyMember.family_id == Family.id)
            .options(joinedload(FamilyMember.family).joinedload(Family.service))
            .where(FamilyMember.user_id == viewer.id)
            .where(FamilyMember.role != "owner")
            .where(FamilyMember.access_confirmed_at.is_not(None))
            .where(Family.owner_user_id != viewer.id)
            .where(Family.status != "rejected")
            .order_by(FamilyMember.access_confirmed_at.desc())
            .limit(20)
        ).all()
        if ("family_member", m.id) not in rated_keys
    ]

    gb_reqs = [
        r
        for r in db.scalars(
            select(MarketplaceListingRequest)
            .join(
                MarketplaceListing,
                MarketplaceListingRequest.listing_id == MarketplaceListing.id,
            )
            .options(joinedload(MarketplaceListingRequest.listing))
            .where(MarketplaceListingRequest.buyer_user_id == viewer.id)
            .where(MarketplaceListing.seller_user_id != viewer.id)
            .where(MarketplaceListingRequest.status == "closed")
            .where(MarketplaceListingRequest.outcome == "sold")
            .order_by(MarketplaceListingRequest.closed_at.desc())
            .limit(20)
        ).all()
        if ("marketplace_gb", r.id) not in rated_keys
    ]

    acc_reqs = [
        r
        for r in db.scalars(
            select(MarketplaceAccountRequest)
            .join(
                MarketplaceAccountListing,
                MarketplaceAccountRequest.listing_id == MarketplaceAccountListing.id,
            )
            .options(joinedload(MarketplaceAccountRequest.listing))
            .where(MarketplaceAccountRequest.buyer_user_id == viewer.id)
            .where(MarketplaceAccountListing.seller_user_id != viewer.id)
            .where(MarketplaceAccountRequest.status == "closed")
            .where(MarketplaceAccountRequest.outcome == "sold")
            .order_by(MarketplaceAccountRequest.closed_at.desc())
            .limit(20)
        ).all()
        if ("marketplace_account", r.id) not in rated_keys
    ]

    ratee_ids: set[UUID] = set()
    for m in family_memberships:
        ratee_ids.add(m.family.owner_user_id)
    for r in gb_reqs:
        ratee_ids.add(r.listing.seller_user_id)
    for r in acc_reqs:
        ratee_ids.add(r.listing.seller_user_id)

    names_by_id: dict[UUID, str] = {}
    if ratee_ids:
        for uid, public_name in db.execute(
            select(User.id, User.public_name).where(User.id.in_(ratee_ids))
        ).all():
            names_by_id[uid] = public_name or default_avatar_name(uid)

    prompts: list[PendingRatingPromptOut] = []

    for member in family_memberships:
        fam = member.family
        ratee_name = names_by_id.get(
            fam.owner_user_id, default_avatar_name(fam.owner_user_id)
        )
        prompts.append(
            PendingRatingPromptOut(
                deal_kind="family_member",
                deal_id=member.id,
                family_id=fam.id,
                ratee_public_name=ratee_name,
                title=fam.plan_name or fam.service.name,
                service_slug=fam.service.slug,
                family_type=fam.family_type,
            )
        )

    for req in gb_reqs:
        ratee_name = names_by_id.get(
            req.listing.seller_user_id,
            default_avatar_name(req.listing.seller_user_id),
        )
        amount = (
            int(req.amount_gb_snapshot)
            if req.amount_gb_snapshot == int(req.amount_gb_snapshot)
            else req.amount_gb_snapshot
        )
        prompts.append(
            PendingRatingPromptOut(
                deal_kind="marketplace_gb",
                deal_id=req.id,
                ratee_public_name=ratee_name,
                title=f"{req.operator_name_snapshot} · {amount} ГБ",
                service_slug=f"{req.operator_slug_snapshot}-family-tariff",
                family_type="tariff",
            )
        )

    for req in acc_reqs:
        ratee_name = names_by_id.get(
            req.listing.seller_user_id,
            default_avatar_name(req.listing.seller_user_id),
        )
        prompts.append(
            PendingRatingPromptOut(
                deal_kind="marketplace_account",
                deal_id=req.id,
                ratee_public_name=ratee_name,
                title=req.title_snapshot or req.service_name_snapshot,
                service_slug=req.service_slug_snapshot,
                family_type="subscription",
            )
        )

    return prompts
