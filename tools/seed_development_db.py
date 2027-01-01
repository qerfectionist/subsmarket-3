"""Unified Development Database Seeder for SubsMarket 3.0.

Populates PostgreSQL with realistic multi-role scenarios:
- Demo Owner (200001): families, listings, incoming requests
- Demo Member (200002): active memberships, payment reports
- Demo Newbie (200003): pending requests to join
"""
from __future__ import annotations

import os
import sys
import uuid
from datetime import timedelta
from decimal import Decimal

# Ensure python path sees backend/src
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend", "src")))

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from subsmarket.catalog.models import FamilyService
from subsmarket.catalog.service import import_family_services
from subsmarket.core.config import settings
from subsmarket.core.database import SessionLocal, utcnow
from subsmarket.dev.seed_market_showcase import seed_market_showcase
from subsmarket.families.models import Family, FamilyMember, FamilyPayment
from subsmarket.families.schemas import FamilyCreate
from subsmarket.families.service import (
    approve_join_request,
    confirm_access_received,
    create_family,
    create_join_request,
    mark_access_provided,
    report_payment_paid,
)
from subsmarket.identity.models import User, UserRating
from subsmarket.identity.service import assign_public_name
from subsmarket.marketplace.account_models import (
    MarketplaceAccountListing,
    MarketplaceAccountRequest,
    MarketplaceAccountService,
)
from subsmarket.marketplace.bootstrap import ensure_development_marketplace_catalog
from subsmarket.marketplace.models import (
    MarketplaceListing,
    MarketplaceListingRequest,
    MarketplaceOperator,
)


def ensure_users(db: Session) -> dict[str, User]:
    user_specs = [
        (200001, "demo_owner", "Айназ", "Owner"),
        (200002, "demo_member", "Баха", "Member"),
        (200003, "demo_newbie", "Дамир", "Newbie"),
        (200004, "aida_buyer", "Аида", "Buyer"),
        (200005, "serik_buyer", "Серик", "Buyer"),
    ]
    users: dict[str, User] = {}
    for uid, username, first_name, role in user_specs:
        user = db.scalar(select(User).where(User.telegram_user_id == uid))
        if not user:
            user = User(
                id=uuid.uuid4(),
                telegram_user_id=uid,
                username=username,
                first_name=f"{first_name} ({role})",
                status="active",
            )
            db.add(user)
            db.flush()
        assign_public_name(db, user)
        users[username] = user
    return users


def _safe_create_family(db: Session, owner: User, payload: FamilyCreate) -> Family | None:
    try:
        return create_family(db, owner, payload, bypass_owner_limit=True)
    except HTTPException as exc:
        if exc.detail in {
            "OWNER_ACTIVE_FAMILY_LIMIT_REACHED",
            "OWNER_OPEN_RECRUITMENT_LIMIT_REACHED",
        }:
            return None
        raise


def _sample_join_contact(family: Family, username: str) -> str | None:
    meta = family.service.service_metadata if family.service else None
    kind = (meta or {}).get("join_contact")
    if kind == "phone":
        return "+77023334455"
    if kind in {"gmail", "apple_id", "email"}:
        return f"{username.replace('_', '.')}@gmail.com"
    return None


def seed_families(db: Session, users: dict[str, User]) -> None:
    owner = users["demo_owner"]
    member = users["demo_member"]
    newbie = users["demo_newbie"]

    services = db.scalars(select(FamilyService).where(FamilyService.status == "active")).all()
    if not services:
        import_family_services(db, settings.catalog_file, activate_demo=True)
        services = db.scalars(select(FamilyService).where(FamilyService.status == "active")).all()

    yt_service = next((s for s in services if "youtube" in s.slug.lower()), services[0] if services else None)
    spotify_service = next((s for s in services if "spotify" in s.slug.lower()), None)
    apple_service = next((s for s in services if "apple" in s.slug.lower()), None)

    today = utcnow().date()

    # 1. Active YouTube Family with Member & Pending Newbie
    if yt_service and not db.scalar(select(Family).where(Family.service_id == yt_service.id)):
        yt_family = _safe_create_family(
            db,
            owner,
            FamilyCreate(
                service_id=yt_service.id,
                plan_name=None,
                max_members=5,
                total_price_kzt=2500,
                payment_day=15,
                next_payment_date=today + timedelta(days=12),
                payment_phone="+77011112233",
                payment_bank="kaspi",
            ),
        )
        if yt_family is not None:
            db.flush()
            req1 = create_join_request(
                db, member, yt_family.id, join_contact="demo.member@gmail.com", rules_confirmed=True
            )
            db.flush()
            approve_join_request(db, owner, req1.id)
            db.flush()
            m1 = db.scalar(
                select(FamilyMember).where(FamilyMember.family_id == yt_family.id, FamilyMember.user_id == member.id)
            )
            if m1:
                mark_access_provided(db, owner, m1.id)
                db.flush()
                confirm_access_received(db, member, m1.id)
                db.flush()
            create_join_request(db, newbie, yt_family.id, join_contact="demo.newbie@gmail.com", rules_confirmed=True)
            db.flush()

    # 2. Spotify Family with reported payment waiting confirmation
    if spotify_service and not db.scalar(select(Family).where(Family.service_id == spotify_service.id)):
        spot_family = _safe_create_family(
            db,
            owner,
            FamilyCreate(
                service_id=spotify_service.id,
                plan_name=None,
                max_members=6,
                total_price_kzt=2800,
                payment_day=5,
                next_payment_date=today + timedelta(days=2),
                payment_phone="+77011112233",
                payment_bank="kaspi",
            ),
        )
        if spot_family is not None:
            db.flush()
            req2 = create_join_request(
                db, member, spot_family.id, join_contact=_sample_join_contact(spot_family, member.username), rules_confirmed=True
            )
            db.flush()
            approve_join_request(db, owner, req2.id)
            db.flush()
            m2 = db.scalar(
                select(FamilyMember).where(FamilyMember.family_id == spot_family.id, FamilyMember.user_id == member.id)
            )
            if m2:
                mark_access_provided(db, owner, m2.id)
                db.flush()
                confirm_access_received(db, member, m2.id)
                db.flush()
                payment = db.scalar(
                    select(FamilyPayment).where(
                        FamilyPayment.family_id == spot_family.id, FamilyPayment.member_id == m2.id
                    )
                )
                if payment and payment.status == "pending":
                    report_payment_paid(db, member, payment.id)
                    db.flush()

    # 3. Apple One Family owned by member
    if apple_service and not db.scalar(select(Family).where(Family.service_id == apple_service.id)):
        plan_name = "Семейный" if getattr(apple_service, "family_type", "") == "tariff" else None
        _safe_create_family(
            db,
            member,
            FamilyCreate(
                service_id=apple_service.id,
                plan_name=plan_name,
                max_members=4,
                total_price_kzt=3500,
                payment_day=20,
                next_payment_date=today + timedelta(days=17),
                payment_phone="+77022223344",
                payment_bank="halyk",
            ),
        )
        db.flush()


def seed_marketplace(db: Session, users: dict[str, User]) -> None:
    owner = users["demo_owner"]
    buyer_aida = users["aida_buyer"]
    buyer_serik = users["serik_buyer"]

    ensure_development_marketplace_catalog(db)
    now = utcnow()

    # GB Listing
    tele2 = db.scalar(select(MarketplaceOperator).where(MarketplaceOperator.slug == "tele2"))
    if tele2:
        existing_gb = db.scalar(select(MarketplaceListing).where(MarketplaceListing.seller_user_id == owner.id))
        if not existing_gb:
            gb_listing = MarketplaceListing(
                id=uuid.uuid4(),
                seller_user_id=owner.id,
                operator_id=tele2.id,
                price_per_gb_kzt=120,
                description="Быстрая передача гигабайтов",
                status="active",
                expires_at=now + timedelta(days=7),
            )
            db.add(gb_listing)
            db.flush()

            # Add incoming request
            req = MarketplaceListingRequest(
                id=uuid.uuid4(),
                listing_id=gb_listing.id,
                buyer_user_id=buyer_aida.id,
                operator_slug_snapshot=tele2.slug,
                operator_name_snapshot=tele2.name,
                amount_gb_snapshot=Decimal("25.00"),
                price_per_gb_kzt_snapshot=120,
                total_price_kzt_snapshot=3000,
                status="pending",
            )
            db.add(req)
            db.flush()

    # Account Listing
    chatgpt = db.scalar(select(MarketplaceAccountService).where(MarketplaceAccountService.slug == "chatgpt"))
    if chatgpt:
        existing_acc = db.scalar(select(MarketplaceAccountListing).where(MarketplaceAccountListing.seller_user_id == owner.id))
        if not existing_acc:
            acc_listing = MarketplaceAccountListing(
                id=uuid.uuid4(),
                seller_user_id=owner.id,
                service_id=chatgpt.id,
                title="ChatGPT Plus 1 месяц (Личный)",
                price_kzt=9500,
                plan_code="plus",
                period_months=1,
                delivery="own_account",
                status="active",
                expires_at=now + timedelta(days=30),
            )
            db.add(acc_listing)
            db.flush()

            # Add incoming request
            req_acc = MarketplaceAccountRequest(
                id=uuid.uuid4(),
                listing_id=acc_listing.id,
                buyer_user_id=buyer_serik.id,
                service_slug_snapshot=chatgpt.slug,
                service_name_snapshot=chatgpt.name,
                title_snapshot=acc_listing.title,
                price_kzt_snapshot=acc_listing.price_kzt,
                status="pending",
            )
            db.add(req_acc)
            db.flush()


def seed_profile_showcase(db: Session, users: dict[str, User]) -> None:
    """Populate idempotent bio, completed deals, and ratings for local profile preview."""
    owner, member = users["demo_owner"], users["demo_member"]
    buyer_aida, buyer_serik = users["aida_buyer"], users["serik_buyer"]
    now = utcnow()
    today = now.date()

    owner.is_trusted_organizer = True
    owner.bio = owner.bio or "Делю семейные подписки и лишние гигабайты. Продлеваю всегда день в день."
    member.bio = member.bio or "Участвую в семейных подписках и оплачиваю вовремя."
    db.flush()

    confirmed_family = list(
        db.scalars(
            select(FamilyMember)
            .join(Family, FamilyMember.family_id == Family.id)
            .where(
                Family.owner_user_id == owner.id,
                Family.status != "rejected",
                FamilyMember.role != "owner",
                FamilyMember.access_confirmed_at.is_not(None),
            )
        ).all()
    )
    if not confirmed_family:
        active_owned = list(
            db.scalars(
                select(Family)
                .where(Family.owner_user_id == owner.id, Family.status == "active", Family.active_members_count < Family.max_members)
                .order_by(Family.created_at.desc())
            ).all()
        )
        owner_family = next((f for f in active_owned if f.chat is None or f.chat.status == "connected"), None)
        if owner_family is None:
            yt_service = db.scalar(select(FamilyService).where(FamilyService.slug == "youtube-premium", FamilyService.status == "active"))
            service = yt_service or db.scalar(select(FamilyService).where(FamilyService.status == "active"))
            if service:
                plan_name = "Семейный" if getattr(service, "family_type", "") == "tariff" else None
                owner_family = create_family(
                    db,
                    owner,
                    FamilyCreate(
                        service_id=service.id,
                        plan_name=plan_name,
                        max_members=5,
                        total_price_kzt=2500,
                        payment_day=15,
                        next_payment_date=today + timedelta(days=12),
                        payment_phone="+77011112233",
                        payment_bank="kaspi",
                    ),
                    bypass_owner_limit=True,
                )
        if owner_family is not None:
            existing_ids = set(db.scalars(select(FamilyMember.user_id).where(FamilyMember.family_id == owner_family.id)).all())
            candidate = next((u for u in (buyer_aida, member, buyer_serik) if u.id not in existing_ids), None)
            if candidate is not None:
                contact = _sample_join_contact(owner_family, candidate.username)
                req = create_join_request(db, candidate, owner_family.id, join_contact=contact, rules_confirmed=True)
                approve_join_request(db, owner, req.id)
                row = db.scalar(
                    select(FamilyMember).where(FamilyMember.family_id == owner_family.id, FamilyMember.user_id == candidate.id)
                )
                if row is not None:
                    mark_access_provided(db, owner, row.id)
                    confirm_access_received(db, candidate, row.id)
                    confirmed_family.append(row)

    tele2 = db.scalar(select(MarketplaceOperator).where(MarketplaceOperator.slug == "tele2"))
    gb_listing = db.scalar(
        select(MarketplaceListing).where(MarketplaceListing.seller_user_id == owner.id, MarketplaceListing.status == "active")
    )
    if gb_listing is None:
        gb_listing = db.scalar(
            select(MarketplaceListing).where(
                MarketplaceListing.seller_user_id == owner.id,
                MarketplaceListing.status.in_(("paused", "expired")),
            )
        )
        if gb_listing is not None:
            gb_listing.status = "active"
            gb_listing.expires_at = now + timedelta(days=7)
        elif tele2 is not None:
            gb_listing = MarketplaceListing(
                id=uuid.uuid4(),
                seller_user_id=owner.id,
                operator_id=tele2.id,
                price_per_gb_kzt=120,
                description="Быстрая передача гигабайтов",
                status="active",
                expires_at=now + timedelta(days=7),
            )
            db.add(gb_listing)
    db.flush()

    sold_gb = list(
        db.scalars(
            select(MarketplaceListingRequest)
            .join(MarketplaceListing, MarketplaceListingRequest.listing_id == MarketplaceListing.id)
            .where(MarketplaceListing.seller_user_id == owner.id, MarketplaceListingRequest.status == "closed", MarketplaceListingRequest.outcome == "sold")
        ).all()
    )
    if not sold_gb and gb_listing is not None:
        gb_op = gb_listing.operator or db.get(MarketplaceOperator, gb_listing.operator_id)
        gb_req = MarketplaceListingRequest(
            id=uuid.uuid4(),
            listing_id=gb_listing.id,
            buyer_user_id=buyer_serik.id,
            operator_slug_snapshot=gb_op.slug if gb_op else "tele2",
            operator_name_snapshot=gb_op.name if gb_op else "Tele2",
            amount_gb_snapshot=Decimal("10.00"),
            price_per_gb_kzt_snapshot=gb_listing.price_per_gb_kzt,
            total_price_kzt_snapshot=gb_listing.price_per_gb_kzt * 10,
            status="closed",
            outcome="sold",
            decided_at=now - timedelta(days=3),
            closed_at=now - timedelta(days=2),
        )
        db.add(gb_req)
        db.flush()
        sold_gb.append(gb_req)

    chatgpt = db.scalar(select(MarketplaceAccountService).where(MarketplaceAccountService.slug == "chatgpt"))
    acc_listing = db.scalar(select(MarketplaceAccountListing).where(MarketplaceAccountListing.seller_user_id == owner.id, MarketplaceAccountListing.status == "active"))
    if acc_listing is None and chatgpt is not None:
        acc_listing = MarketplaceAccountListing(
            id=uuid.uuid4(),
            seller_user_id=owner.id,
            service_id=chatgpt.id,
            title="ChatGPT Plus 1 месяц (Личный)",
            price_kzt=9500,
            plan_code="plus",
            period_months=1,
            delivery="own_account",
            status="active",
            expires_at=now + timedelta(days=30),
        )
        db.add(acc_listing)
        db.flush()

    sold_acc = list(
        db.scalars(
            select(MarketplaceAccountRequest)
            .join(MarketplaceAccountListing, MarketplaceAccountRequest.listing_id == MarketplaceAccountListing.id)
            .where(MarketplaceAccountListing.seller_user_id == owner.id, MarketplaceAccountRequest.status == "closed", MarketplaceAccountRequest.outcome == "sold")
        ).all()
    )
    if not sold_acc and acc_listing is not None and chatgpt is not None:
        for buyer, offset in ((buyer_aida, timedelta(days=1)), (member, timedelta(hours=6))):
            acc_req = MarketplaceAccountRequest(
                id=uuid.uuid4(),
                listing_id=acc_listing.id,
                buyer_user_id=buyer.id,
                service_slug_snapshot=chatgpt.slug,
                service_name_snapshot=chatgpt.name,
                title_snapshot=acc_listing.title,
                price_kzt_snapshot=acc_listing.price_kzt,
                status="closed",
                outcome="sold",
                decided_at=now - offset - timedelta(hours=2),
                closed_at=now - offset,
            )
            db.add(acc_req)
            sold_acc.append(acc_req)
        db.flush()

    targets = [
        *((row.user_id, "family_member", row.id) for row in confirmed_family),
        *((req.buyer_user_id, "marketplace_gb", req.id) for req in sold_gb),
        *((req.buyer_user_id, "marketplace_account", req.id) for req in sold_acc),
    ]
    scores = [5, 5, 5, 4]
    for idx, (rater_id, deal_kind, deal_id) in enumerate(targets[:4]):
        if rater_id == owner.id:
            continue
        exists = db.scalar(
            select(UserRating).where(UserRating.rater_user_id == rater_id, UserRating.deal_kind == deal_kind, UserRating.deal_id == deal_id)
        )
        if not exists:
            db.add(UserRating(rater_user_id=rater_id, ratee_user_id=owner.id, deal_kind=deal_kind, deal_id=deal_id, score=scores[idx % len(scores)]))
    db.flush()


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print("[SubsMarket 3.0] Seeding development database...")
    with SessionLocal() as db:
        users = ensure_users(db)
        print(f"  + Users verified: {', '.join(users.keys())}")

        seed_families(db, users)
        print("  + Families seeded (Active, Reported Payment, Open Slots, Pending Requests)")

        seed_marketplace(db, users)
        print("  + Marketplace seeded (GB & Accounts with incoming buyer requests)")

        seed_profile_showcase(db, users)
        print("  + Profile showcase seeded (bio, completed deals, ratings)")

        showcase_created = seed_market_showcase(db)
        print(f"  + Market showcase synced ({showcase_created})")

        db.commit()
    print("SUCCESS: Seed completed! Environment is ready for multi-role testing.")


if __name__ == "__main__":
    main()
