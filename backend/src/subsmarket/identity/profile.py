"""Profile queries, privacy-safe public profile aggregation, and deal ratings."""

from __future__ import annotations

from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from subsmarket.core.database import utcnow
from subsmarket.families.models import Family, FamilyMember
from subsmarket.identity.avatars import default_avatar_name
from subsmarket.identity.badges import compute_merit_badges
from subsmarket.identity.models import User, UserRating
from subsmarket.identity.schemas import (
    PendingRatingDealOut,
    ProfileAccountOfferOut,
    ProfileBioUpdate,
    ProfileFamilyOfferOut,
    ProfileGigabytesOfferOut,
    ProfileRatingCreate,
    PublicProfileOut,
)
from subsmarket.identity.tracks import compute_personal_tracks
from subsmarket.marketplace.account_catalog import find_plan
from subsmarket.marketplace.account_models import (
    MarketplaceAccountListing,
    MarketplaceAccountRequest,
)
from subsmarket.marketplace.models import (
    MarketplaceListing,
    MarketplaceListingRequest,
)
from subsmarket.marketplace.time import as_utc


def resolve_public_name(user: User) -> str:
    return user.public_name or default_avatar_name(user.id)


def resolve_user_by_public_name(db: Session, public_name: str) -> User:
    cleaned = public_name.strip()
    user = db.scalar(select(User).where(User.public_name == cleaned))
    if user is None:
        # Fallback for test or legacy fixtures without an assigned pool alias.
        candidates = db.scalars(select(User).where(User.public_name.is_(None))).all()
        user = next(
            (
                candidate
                for candidate in candidates
                if default_avatar_name(candidate.id) == cleaned
            ),
            None,
        )
    if user is None or user.status != "active":
        raise HTTPException(status_code=404, detail="PROFILE_NOT_FOUND")
    return user


def _rating_summary(db: Session, ratee_id: UUID) -> tuple[float | None, int]:
    avg_val, count_val = db.execute(
        select(func.avg(UserRating.score), func.count(UserRating.id)).where(
            UserRating.ratee_user_id == ratee_id
        )
    ).one()
    count = int(count_val or 0)
    if count <= 0 or avg_val is None:
        return None, 0
    return round(float(avg_val), 1), count


def _completed_deals_summary(
    db: Session,
    ratee_id: UUID,
) -> tuple[int, list[str]]:
    family_deals_count = int(
        db.scalar(
            select(func.count(FamilyMember.id))
            .join(Family, FamilyMember.family_id == Family.id)
            .where(Family.owner_user_id == ratee_id)
            .where(Family.status != "rejected")
            .where(FamilyMember.role != "owner")
            .where(FamilyMember.access_confirmed_at.is_not(None))
        )
        or 0
    )
    gb_deals_count = int(
        db.scalar(
            select(func.count(MarketplaceListingRequest.id))
            .join(
                MarketplaceListing,
                MarketplaceListingRequest.listing_id == MarketplaceListing.id,
            )
            .where(MarketplaceListing.seller_user_id == ratee_id)
            .where(MarketplaceListingRequest.status == "closed")
            .where(MarketplaceListingRequest.outcome == "sold")
        )
        or 0
    )
    account_deals_count = int(
        db.scalar(
            select(func.count(MarketplaceAccountRequest.id))
            .join(
                MarketplaceAccountListing,
                MarketplaceAccountRequest.listing_id == MarketplaceAccountListing.id,
            )
            .where(MarketplaceAccountListing.seller_user_id == ratee_id)
            .where(MarketplaceAccountRequest.status == "closed")
            .where(MarketplaceAccountRequest.outcome == "sold")
        )
        or 0
    )

    recent_events: list[tuple[object, str]] = []
    family_rows = db.scalars(
        select(FamilyMember)
        .join(Family, FamilyMember.family_id == Family.id)
        .options(joinedload(FamilyMember.family).joinedload(Family.service))
        .where(Family.owner_user_id == ratee_id)
        .where(Family.status != "rejected")
        .where(FamilyMember.role != "owner")
        .where(FamilyMember.access_confirmed_at.is_not(None))
        .order_by(FamilyMember.access_confirmed_at.desc())
        .limit(6)
    ).all()
    for member in family_rows:
        if member.access_confirmed_at and member.family and member.family.service:
            recent_events.append(
                (as_utc(member.access_confirmed_at), member.family.service.slug)
            )

    gb_rows = db.scalars(
        select(MarketplaceListingRequest)
        .join(
            MarketplaceListing,
            MarketplaceListingRequest.listing_id == MarketplaceListing.id,
        )
        .where(MarketplaceListing.seller_user_id == ratee_id)
        .where(MarketplaceListingRequest.status == "closed")
        .where(MarketplaceListingRequest.outcome == "sold")
        .order_by(
            MarketplaceListingRequest.closed_at.desc(),
            MarketplaceListingRequest.created_at.desc(),
        )
        .limit(6)
    ).all()
    for req in gb_rows:
        ts = req.closed_at or req.created_at
        recent_events.append(
            (as_utc(ts), f"{req.operator_slug_snapshot}-family-tariff")
        )

    account_rows = db.scalars(
        select(MarketplaceAccountRequest)
        .join(
            MarketplaceAccountListing,
            MarketplaceAccountRequest.listing_id == MarketplaceAccountListing.id,
        )
        .where(MarketplaceAccountListing.seller_user_id == ratee_id)
        .where(MarketplaceAccountRequest.status == "closed")
        .where(MarketplaceAccountRequest.outcome == "sold")
        .order_by(
            MarketplaceAccountRequest.closed_at.desc(),
            MarketplaceAccountRequest.created_at.desc(),
        )
        .limit(6)
    ).all()
    for req in account_rows:
        ts = req.closed_at or req.created_at
        recent_events.append((as_utc(ts), req.service_slug_snapshot))

    recent_events.sort(key=lambda item: item[0], reverse=True)
    slugs: list[str] = []
    for _, slug in recent_events:
        if slug and slug not in slugs:
            slugs.append(slug)
        if len(slugs) >= 3:
            break

    total_deals = family_deals_count + gb_deals_count + account_deals_count
    return total_deals, slugs


def _active_offers(
    db: Session,
    ratee_id: UUID,
) -> tuple[
    list[ProfileFamilyOfferOut],
    list[ProfileGigabytesOfferOut],
    list[ProfileAccountOfferOut],
]:
    now = utcnow()
    families = db.scalars(
        select(Family)
        .options(joinedload(Family.service))
        .where(Family.owner_user_id == ratee_id)
        .where(Family.status == "active")
        .where(Family.is_search_visible.is_(True))
        .where(Family.active_members_count < Family.max_members)
        .order_by(Family.created_at.desc())
        .limit(12)
    ).all()
    family_offers = [
        ProfileFamilyOfferOut(
            id=f.id,
            family_type=f.family_type,
            service_slug=f.service.slug,
            service_name=f.service.name,
            service_variant=f.service.variant,
            plan_name=f.plan_name,
            period=f.period,
            member_share_kzt=f.member_share_kzt,
            max_members=f.max_members,
            free_slots=max(0, f.max_members - f.active_members_count),
            payment_verified=f.payment_proof_verified_at is not None,
        )
        for f in families
    ]

    gb_listings = db.scalars(
        select(MarketplaceListing)
        .options(joinedload(MarketplaceListing.operator))
        .where(MarketplaceListing.seller_user_id == ratee_id)
        .where(MarketplaceListing.status == "active")
        .where(MarketplaceListing.expires_at > now)
        .order_by(MarketplaceListing.published_at.desc())
        .limit(12)
    ).all()
    gb_offers = [
        ProfileGigabytesOfferOut(
            id=item.id,
            operator_slug=item.operator.slug,
            operator_name=item.operator.name,
            sale_mode=item.sale_mode,
            price_per_gb_kzt=item.price_per_gb_kzt,
            bundle_price_kzt=item.bundle_price_kzt,
            max_gb=item.max_gb,
            validity_days=item.operator.validity_days,
        )
        for item in gb_listings
    ]

    account_listings = db.scalars(
        select(MarketplaceAccountListing)
        .options(joinedload(MarketplaceAccountListing.service))
        .where(MarketplaceAccountListing.seller_user_id == ratee_id)
        .where(MarketplaceAccountListing.status == "active")
        .where(MarketplaceAccountListing.expires_at > now)
        .order_by(MarketplaceAccountListing.published_at.desc())
        .limit(12)
    ).all()
    account_offers = [
        ProfileAccountOfferOut(
            id=item.id,
            service_slug=item.service.slug,
            service_name=item.service.name,
            title=item.title,
            plan_name=(
                plan.name
                if item.plan_code
                and (plan := find_plan(item.service.slug, item.plan_code)) is not None
                else None
            ),
            period_months=item.period_months,
            delivery=item.delivery,
            price_kzt=item.price_kzt,
        )
        for item in account_listings
    ]
    return family_offers, gb_offers, account_offers


def _rateable_deals(
    db: Session,
    viewer: User,
    ratee: User,
) -> list[PendingRatingDealOut]:
    if viewer.id == ratee.id:
        return []

    existing_rows = db.scalars(
        select(UserRating)
        .where(UserRating.rater_user_id == viewer.id)
        .where(UserRating.ratee_user_id == ratee.id)
    ).all()
    scores_by_key = {(row.deal_kind, row.deal_id): row.score for row in existing_rows}

    deals: list[PendingRatingDealOut] = []

    family_memberships = db.scalars(
        select(FamilyMember)
        .join(Family, FamilyMember.family_id == Family.id)
        .options(joinedload(FamilyMember.family).joinedload(Family.service))
        .where(FamilyMember.user_id == viewer.id)
        .where(FamilyMember.role != "owner")
        .where(FamilyMember.access_confirmed_at.is_not(None))
        .where(Family.owner_user_id == ratee.id)
        .where(Family.status != "rejected")
        .order_by(FamilyMember.access_confirmed_at.desc())
        .limit(10)
    ).all()
    for member in family_memberships:
        fam = member.family
        title = fam.plan_name or fam.service.name
        deals.append(
            PendingRatingDealOut(
                deal_kind="family_member",
                deal_id=member.id,
                title=title,
                service_slug=fam.service.slug,
                family_type=fam.family_type,
                my_score=scores_by_key.get(("family_member", member.id)),
            )
        )

    gb_reqs = db.scalars(
        select(MarketplaceListingRequest)
        .join(
            MarketplaceListing,
            MarketplaceListingRequest.listing_id == MarketplaceListing.id,
        )
        .where(MarketplaceListingRequest.buyer_user_id == viewer.id)
        .where(MarketplaceListing.seller_user_id == ratee.id)
        .where(MarketplaceListingRequest.status == "closed")
        .where(MarketplaceListingRequest.outcome == "sold")
        .order_by(MarketplaceListingRequest.closed_at.desc())
        .limit(10)
    ).all()
    for req in gb_reqs:
        amount = (
            int(req.amount_gb_snapshot)
            if req.amount_gb_snapshot == int(req.amount_gb_snapshot)
            else req.amount_gb_snapshot
        )
        deals.append(
            PendingRatingDealOut(
                deal_kind="marketplace_gb",
                deal_id=req.id,
                title=f"{req.operator_name_snapshot} · {amount} ГБ",
                service_slug=f"{req.operator_slug_snapshot}-family-tariff",
                my_score=scores_by_key.get(("marketplace_gb", req.id)),
            )
        )

    acc_reqs = db.scalars(
        select(MarketplaceAccountRequest)
        .join(
            MarketplaceAccountListing,
            MarketplaceAccountRequest.listing_id == MarketplaceAccountListing.id,
        )
        .where(MarketplaceAccountRequest.buyer_user_id == viewer.id)
        .where(MarketplaceAccountListing.seller_user_id == ratee.id)
        .where(MarketplaceAccountRequest.status == "closed")
        .where(MarketplaceAccountRequest.outcome == "sold")
        .order_by(MarketplaceAccountRequest.closed_at.desc())
        .limit(10)
    ).all()
    for req in acc_reqs:
        deals.append(
            PendingRatingDealOut(
                deal_kind="marketplace_account",
                deal_id=req.id,
                title=req.title_snapshot or req.service_name_snapshot,
                service_slug=req.service_slug_snapshot,
                my_score=scores_by_key.get(("marketplace_account", req.id)),
            )
        )

    return deals


def build_public_profile(db: Session, viewer: User, target: User) -> PublicProfileOut:
    rating_avg, ratings_count = _rating_summary(db, target.id)
    completed_deals_count, brand_slugs = _completed_deals_summary(db, target.id)
    family_offers, gb_offers, account_offers = _active_offers(db, target.id)

    for slug in (
        [item.service_slug for item in family_offers]
        + [item.service_slug for item in account_offers]
        + [f"{item.operator_slug}-family-tariff" for item in gb_offers]
    ):
        if slug and slug not in brand_slugs:
            brand_slugs.append(slug)
        if len(brand_slugs) >= 3:
            break

    merit_badges, response_median_minutes = compute_merit_badges(
        db,
        target.id,
        user_created_at=target.created_at,
        rating_avg=rating_avg,
        ratings_count=ratings_count,
        completed_deals_count=completed_deals_count,
    )
    is_self = viewer.id == target.id

    return PublicProfileOut(
        public_name=resolve_public_name(target),
        is_trusted_organizer=target.is_trusted_organizer,
        member_since=target.created_at,
        bio=target.bio,
        rating_avg=rating_avg,
        ratings_count=ratings_count,
        completed_deals_count=completed_deals_count,
        response_median_minutes=response_median_minutes,
        recent_brand_slugs=brand_slugs,
        merit_badges=merit_badges,
        personal_tracks=compute_personal_tracks(db, target.id) if is_self else [],
        family_offers=family_offers,
        gigabytes_offers=gb_offers,
        account_offers=account_offers,
        rateable_deals=_rateable_deals(db, viewer, target),
        is_self=is_self,
    )


def get_public_profile(
    db: Session, viewer: User, public_name: str
) -> PublicProfileOut:
    target = resolve_user_by_public_name(db, public_name)
    return build_public_profile(db, viewer, target)


def get_my_profile(db: Session, user: User) -> PublicProfileOut:
    return build_public_profile(db, user, user)


def update_my_profile_bio(
    db: Session, user: User, data: ProfileBioUpdate
) -> User:
    user.bio = data.bio
    db.flush()
    db.refresh(user)
    return user


def _verify_deal_eligibility(
    db: Session, rater: User, ratee: User, data: ProfileRatingCreate
) -> None:
    if data.deal_kind == "family_member":
        member = db.scalar(
            select(FamilyMember)
            .options(joinedload(FamilyMember.family))
            .where(FamilyMember.id == data.deal_id)
        )
        if member is None:
            raise HTTPException(status_code=404, detail="RATING_DEAL_NOT_FOUND")
        if (
            member.user_id != rater.id
            or member.role == "owner"
            or member.access_confirmed_at is None
            or member.family.owner_user_id != ratee.id
            or member.family.status == "rejected"
        ):
            raise HTTPException(status_code=409, detail="RATING_NOT_ELIGIBLE")
        return

    if data.deal_kind == "marketplace_gb":
        req = db.scalar(
            select(MarketplaceListingRequest)
            .options(joinedload(MarketplaceListingRequest.listing))
            .where(MarketplaceListingRequest.id == data.deal_id)
        )
        if req is None:
            raise HTTPException(status_code=404, detail="RATING_DEAL_NOT_FOUND")
        if (
            req.buyer_user_id != rater.id
            or req.listing.seller_user_id != ratee.id
            or req.status != "closed"
            or req.outcome != "sold"
        ):
            raise HTTPException(status_code=409, detail="RATING_NOT_ELIGIBLE")
        return

    req = db.scalar(
        select(MarketplaceAccountRequest)
        .options(joinedload(MarketplaceAccountRequest.listing))
        .where(MarketplaceAccountRequest.id == data.deal_id)
    )
    if req is None:
        raise HTTPException(status_code=404, detail="RATING_DEAL_NOT_FOUND")
    if (
        req.buyer_user_id != rater.id
        or req.listing.seller_user_id != ratee.id
        or req.status != "closed"
        or req.outcome != "sold"
    ):
        raise HTTPException(status_code=409, detail="RATING_NOT_ELIGIBLE")


def submit_user_rating(
    db: Session,
    rater: User,
    public_name: str,
    data: ProfileRatingCreate,
) -> PublicProfileOut:
    ratee = resolve_user_by_public_name(db, public_name)
    if rater.id == ratee.id:
        raise HTTPException(status_code=403, detail="RATING_SELF_FORBIDDEN")

    _verify_deal_eligibility(db, rater, ratee, data)

    existing = db.scalar(
        select(UserRating)
        .where(UserRating.rater_user_id == rater.id)
        .where(UserRating.deal_kind == data.deal_kind)
        .where(UserRating.deal_id == data.deal_id)
    )
    if existing is not None:
        existing.score = data.score
    else:
        db.add(
            UserRating(
                rater_user_id=rater.id,
                ratee_user_id=ratee.id,
                deal_kind=data.deal_kind,
                deal_id=data.deal_id,
                score=data.score,
            )
        )
    db.flush()
    return build_public_profile(db, rater, ratee)
