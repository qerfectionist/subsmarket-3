from __future__ import annotations

from collections.abc import Iterator
from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from subsmarket.catalog.models import FamilyService
from subsmarket.core.database import Base, get_auth_db, get_db, utcnow
from subsmarket.families.models import Family, FamilyMember, FamilyPayment
from subsmarket.identity.models import UserRating
from subsmarket.main import app
from subsmarket.marketplace.account_models import (
    MarketplaceAccountListing,
    MarketplaceAccountRequest,
    MarketplaceAccountService,
)
from subsmarket.marketplace.models import (
    MarketplaceListing,
    MarketplaceListingRequest,
    MarketplaceOperator,
)
from subsmarket.models import import_models


@pytest.fixture()
def db() -> Iterator[Session]:
    import_models()
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with factory() as session:
        yield session
    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture()
def client(db: Session) -> Iterator[TestClient]:
    def _db_with_commit() -> Iterator[Session]:
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise

    app.dependency_overrides[get_db] = _db_with_commit
    app.dependency_overrides[get_auth_db] = lambda: db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def _headers(uid: int, username: str, first_name: str) -> dict[str, str]:
    return {
        "X-Dev-Telegram-User-Id": str(uid),
        "X-Dev-Telegram-Username": username,
        "X-Dev-Telegram-First-Name": first_name,
        "X-Forwarded-For": f"10.77.{uid % 250}.{(uid * 13) % 250}",
    }


def test_me_includes_profile_fields_and_bio_update(client: TestClient) -> None:
    seller_h = _headers(700101, "secret_seller_handle", "Sergei")

    me_res = client.get("/api/me", headers=seller_h)
    assert me_res.status_code == 200
    me_body = me_res.json()
    assert me_body["ok"] is True
    assert me_body["user"]["public_name"]
    assert me_body["user"]["created_at"]
    assert me_body["user"]["bio"] is None

    too_long = client.patch(
        "/api/me/profile",
        headers=seller_h,
        json={"bio": "a" * 141},
    )
    assert too_long.status_code == 422

    updated = client.patch(
        "/api/me/profile",
        headers=seller_h,
        json={"bio": "  Делю   семейные  подписки и продаю ГБ.  "},
    )
    assert updated.status_code == 200
    assert updated.json()["bio"] == "Делю семейные подписки и продаю ГБ."

    public_name = me_body["user"]["public_name"]
    own_profile = client.get("/api/me/profile", headers=seller_h)
    assert own_profile.status_code == 200
    payload = own_profile.json()
    assert payload["public_name"] == public_name
    assert payload["bio"] == "Делю семейные подписки и продаю ГБ."
    assert payload["is_self"] is True
    assert payload["completed_deals_count"] == 0
    assert payload["ratings_count"] == 0
    assert payload["rating_avg"] is None

    # Privacy check: never expose raw Telegram username or user_id on public profile.
    buyer_h = _headers(700102, "buyer_one", "Aida")
    client.get("/api/me", headers=buyer_h)
    as_buyer = client.get(f"/api/profiles/{public_name}", headers=buyer_h)
    assert as_buyer.status_code == 200
    raw = as_buyer.text
    assert "secret_seller_handle" not in raw
    assert "700101" not in raw
    assert as_buyer.json()["is_self"] is False


def test_public_profile_counts_all_verticals_and_enforces_rating_eligibility(
    client: TestClient,
    db: Session,
) -> None:
    seller_h = _headers(700201, "seller_pro", "Denis")
    buyer_h = _headers(700202, "buyer_pro", "Timur")

    seller_me = client.get("/api/me", headers=seller_h).json()["user"]
    buyer_me = client.get("/api/me", headers=buyer_h).json()["user"]
    seller_id = UUID(seller_me["id"])
    buyer_id = UUID(buyer_me["id"])
    seller_public = seller_me["public_name"]

    # Create catalog fixtures + completed & pending deals
    svc = FamilyService(
        slug="yandex-plus",
        name="Яндекс Плюс",
        variant="Мульти",
        family_type="subscription",
        category="music",
        max_members=4,
        supported_periods=["monthly"],
        status="active",
        service_metadata={},
    )
    op = MarketplaceOperator(slug="beeline", name="Beeline", is_active=True)
    acc_svc = MarketplaceAccountService(slug="chatgpt", name="ChatGPT", is_active=True)
    db.add_all([svc, op, acc_svc])
    db.flush()

    now = utcnow()
    fam = Family(
        service_id=svc.id,
        owner_user_id=seller_id,
        family_type="subscription",
        status="active",
        is_search_visible=True,
        period="monthly",
        max_members=4,
        active_members_count=2,
        total_price_kzt=3800,
        member_share_kzt=950,
        rounding_delta_kzt=0,
        payment_day=15,
        next_payment_date=date.today() + timedelta(days=10),
    )
    db.add(fam)
    db.flush()

    confirmed_member = FamilyMember(
        family_id=fam.id,
        user_id=buyer_id,
        role="member",
        status="active",
        access_confirmed_at=now - timedelta(hours=4),
    )
    pending_member = FamilyMember(
        family_id=fam.id,
        user_id=buyer_id,
        role="member",
        status="awaiting_confirmation",
        access_confirmed_at=None,
    )
    gb_listing = MarketplaceListing(
        seller_user_id=seller_id,
        operator_id=op.id,
        sale_mode="per_gb",
        price_per_gb_kzt=200,
        max_gb=10,
        status="active",
        expires_at=now + timedelta(days=5),
    )
    acc_listing = MarketplaceAccountListing(
        seller_user_id=seller_id,
        service_id=acc_svc.id,
        title="ChatGPT Plus · 1 мес",
        price_kzt=3990,
        plan_code="plus",
        period_months=1,
        delivery="own_account",
        status="active",
        expires_at=now + timedelta(days=5),
    )
    db.add_all([confirmed_member, pending_member, gb_listing, acc_listing])
    db.flush()

    gb_sold = MarketplaceListingRequest(
        listing_id=gb_listing.id,
        buyer_user_id=buyer_id,
        status="closed",
        outcome="sold",
        operator_slug_snapshot="beeline",
        operator_name_snapshot="Beeline",
        amount_gb_snapshot=Decimal("5.00"),
        price_per_gb_kzt_snapshot=200,
        total_price_kzt_snapshot=1000,
        closed_at=now - timedelta(hours=2),
    )
    gb_not_sold = MarketplaceListingRequest(
        listing_id=gb_listing.id,
        buyer_user_id=buyer_id,
        status="closed",
        outcome="not_sold",
        operator_slug_snapshot="beeline",
        operator_name_snapshot="Beeline",
        amount_gb_snapshot=Decimal("2.00"),
        price_per_gb_kzt_snapshot=200,
        total_price_kzt_snapshot=400,
        closed_at=now - timedelta(hours=1),
    )
    acc_sold = MarketplaceAccountRequest(
        listing_id=acc_listing.id,
        buyer_user_id=buyer_id,
        status="closed",
        outcome="sold",
        service_slug_snapshot="chatgpt",
        service_name_snapshot="ChatGPT",
        title_snapshot="ChatGPT Plus · 1 мес",
        price_kzt_snapshot=3990,
        closed_at=now - timedelta(minutes=30),
    )
    db.add_all([gb_sold, gb_not_sold, acc_sold])
    db.commit()

    # Self-rating is forbidden
    self_rate = client.post(
        f"/api/profiles/{seller_public}/ratings",
        headers=seller_h,
        json={"deal_kind": "marketplace_gb", "deal_id": str(gb_sold.id), "score": 5},
    )
    assert self_rate.status_code == 403
    assert self_rate.json()["detail"] == "RATING_SELF_FORBIDDEN"

    # Unconfirmed member and not_sold deal are ineligible
    bad_member = client.post(
        f"/api/profiles/{seller_public}/ratings",
        headers=buyer_h,
        json={
            "deal_kind": "family_member",
            "deal_id": str(pending_member.id),
            "score": 4,
        },
    )
    assert bad_member.status_code == 409
    assert bad_member.json()["detail"] == "RATING_NOT_ELIGIBLE"

    bad_gb = client.post(
        f"/api/profiles/{seller_public}/ratings",
        headers=buyer_h,
        json={
            "deal_kind": "marketplace_gb",
            "deal_id": str(gb_not_sold.id),
            "score": 1,
        },
    )
    assert bad_gb.status_code == 409

    # Valid ratings across all 3 deal kinds
    r1 = client.post(
        f"/api/profiles/{seller_public}/ratings",
        headers=buyer_h,
        json={
            "deal_kind": "family_member",
            "deal_id": str(confirmed_member.id),
            "score": 5,
        },
    )
    assert r1.status_code == 200
    r2 = client.post(
        f"/api/profiles/{seller_public}/ratings",
        headers=buyer_h,
        json={
            "deal_kind": "marketplace_gb",
            "deal_id": str(gb_sold.id),
            "score": 4,
        },
    )
    assert r2.status_code == 200

    # Updating rating on same deal replaces previous score instead of duplicating
    r2_update = client.post(
        f"/api/profiles/{seller_public}/ratings",
        headers=buyer_h,
        json={
            "deal_kind": "marketplace_account",
            "deal_id": str(acc_sold.id),
            "score": 5,
        },
    )
    assert r2_update.status_code == 200
    body = r2_update.json()

    assert body["completed_deals_count"] == 3
    assert body["ratings_count"] == 3
    assert body["rating_avg"] == 4.7
    assert body["recent_brand_slugs"] == [
        "chatgpt",
        "beeline-family-tariff",
        "yandex-plus",
    ]
    assert len(body["family_offers"]) == 1
    assert len(body["gigabytes_offers"]) == 1
    assert len(body["account_offers"]) == 1
    assert len(body["rateable_deals"]) == 3
    assert all(deal["my_score"] is not None for deal in body["rateable_deals"])


def test_profile_merit_badges_reflect_real_speed_ratings_and_tenure(
    client: TestClient,
    db: Session,
) -> None:
    seller_h = _headers(700301, "badge_seller", "Daniyar")
    seller_me = client.get("/api/me", headers=seller_h).json()["user"]
    seller_id = UUID(seller_me["id"])

    svc = FamilyService(
        slug="youtube-premium",
        name="YouTube Premium",
        variant=None,
        family_type="subscription",
        category="video",
        max_members=6,
        supported_periods=["monthly"],
        status="active",
        service_metadata={},
    )
    op = MarketplaceOperator(slug="tele2", name="Tele2", is_active=True)
    db.add_all([svc, op])
    db.flush()

    now = utcnow()
    fam = Family(
        service_id=svc.id,
        owner_user_id=seller_id,
        family_type="subscription",
        period="monthly",
        max_members=6,
        active_members_count=2,
        total_price_kzt=3600,
        member_share_kzt=600,
        rounding_delta_kzt=0,
        payment_day=15,
        next_payment_date=date.today() + timedelta(days=10),
        status="active",
        is_search_visible=True,
        created_at=now - timedelta(days=95),
    )
    gb_listing = MarketplaceListing(
        seller_user_id=seller_id,
        listing_type="mobile_data",
        operator_id=op.id,
        price_per_gb_kzt=100,
        max_gb=30,
        status="active",
        expires_at=now + timedelta(days=7),
    )
    db.add_all([fam, gb_listing])
    db.flush()

    raters = []
    for idx in range(5):
        rater = client.get(
            "/api/me",
            headers=_headers(700310 + idx, f"rater_{idx}", f"R{idx}"),
        ).json()["user"]
        rater_id = UUID(rater["id"])
        raters.append(rater_id)
        db.add(
            UserRating(
                rater_user_id=rater_id,
                ratee_user_id=seller_id,
                deal_kind="marketplace_gb",
                deal_id=UUID(int=900 + idx),
                score=5,
            )
        )

    member = FamilyMember(
        family_id=fam.id,
        user_id=raters[0],
        role="member",
        status="active",
    )
    db.add(member)
    db.flush()
    db.add(
        FamilyPayment(
            family_id=fam.id,
            member_id=member.id,
            kind="monthly",
            status="paid",
            amount_kzt=600,
            period="monthly",
            period_start=date.today() - timedelta(days=15),
            period_end=date.today() + timedelta(days=15),
            due_at=now - timedelta(days=15),
            confirmed_paid_at=now - timedelta(days=10),
        )
    )

    for idx in range(10):
        req_created = now - timedelta(hours=2)
        db.add(
            MarketplaceListingRequest(
                listing_id=gb_listing.id,
                buyer_user_id=raters[idx % len(raters)],
                status="closed",
                outcome="sold",
                operator_slug_snapshot="tele2",
                operator_name_snapshot="Tele2",
                amount_gb_snapshot=Decimal("2"),
                price_per_gb_kzt_snapshot=100,
                total_price_kzt_snapshot=200,
                created_at=req_created,
                decided_at=req_created + timedelta(minutes=3),
                closed_at=req_created + timedelta(minutes=10),
            )
        )
    # One overnight miss out of 11 requests stays above 90% SLA.
    db.add(
        MarketplaceListingRequest(
            listing_id=gb_listing.id,
            buyer_user_id=raters[0],
            status="expired",
            operator_slug_snapshot="tele2",
            operator_name_snapshot="Tele2",
            amount_gb_snapshot=Decimal("2"),
            price_per_gb_kzt_snapshot=100,
            total_price_kzt_snapshot=200,
            created_at=now - timedelta(hours=5),
        )
    )
    db.commit()

    res = client.get("/api/me/profile", headers=seller_h)
    assert res.status_code == 200
    badges = {b["key"]: b for b in res.json()["merit_badges"]}
    assert badges["fast_reply"]["earned"] is True
    assert badges["fast_reply"]["metric_label"] == "~3 мин"
    assert badges["top_rating"]["earned"] is True
    assert badges["top_rating"]["metric_label"] == "5.0 ★"
    assert badges["deal_pro"]["earned"] is True
    assert badges["deal_pro"]["metric_label"] == "10 сделок"
    assert badges["steady_family"]["earned"] is True
    assert badges["steady_family"]["level"] == 2
    assert badges["steady_family"]["title"] == "Проверено временем"
    assert badges["steady_family"]["metric_label"] == "3 мес."
    assert badges["multi_family"]["earned"] is False
    assert badges["multi_family"]["metric_label"] == "1 из 2 семей"


def test_profile_merit_badges_block_single_buyer_farming_and_fast_rejects(
    client: TestClient,
    db: Session,
) -> None:
    seller_h = _headers(700401, "gamer_seller", "Gleb")
    buyer_h = _headers(700402, "friend_buyer", "Fedor")
    seller_id = UUID(client.get("/api/me", headers=seller_h).json()["user"]["id"])
    buyer_id = UUID(client.get("/api/me", headers=buyer_h).json()["user"]["id"])

    svc = FamilyService(
        slug="spotify-family",
        name="Spotify",
        variant=None,
        family_type="subscription",
        category="music",
        max_members=6,
        supported_periods=["monthly"],
        status="active",
        service_metadata={},
    )
    op = MarketplaceOperator(slug="altel", name="Altel", is_active=True)
    db.add_all([svc, op])
    db.flush()

    now = utcnow()
    # Empty 95-day-old family with only owner must NOT earn steady_family.
    db.add(
        Family(
            service_id=svc.id,
            owner_user_id=seller_id,
            family_type="subscription",
            period="monthly",
            max_members=6,
            active_members_count=1,
            total_price_kzt=3000,
            member_share_kzt=500,
            rounding_delta_kzt=0,
            payment_day=10,
            next_payment_date=date.today() + timedelta(days=5),
            status="active",
            is_search_visible=True,
            created_at=now - timedelta(days=95),
        )
    )
    gb_listing = MarketplaceListing(
        seller_user_id=seller_id,
        listing_type="mobile_data",
        operator_id=op.id,
        price_per_gb_kzt=100,
        max_gb=30,
        status="active",
        expires_at=now + timedelta(days=7),
    )
    db.add(gb_listing)
    db.flush()

    # 10 sold deals + 5 ratings all from the SAME friend -> anti-gaming blocks badges.
    for idx in range(5):
        db.add(
            UserRating(
                rater_user_id=buyer_id,
                ratee_user_id=seller_id,
                deal_kind="marketplace_gb",
                deal_id=UUID(int=1200 + idx),
                score=5,
            )
        )
    for _ in range(10):
        created = now - timedelta(hours=1)
        db.add(
            MarketplaceListingRequest(
                listing_id=gb_listing.id,
                buyer_user_id=buyer_id,
                status="closed",
                outcome="sold",
                operator_slug_snapshot="altel",
                operator_name_snapshot="Altel",
                amount_gb_snapshot=Decimal("1"),
                price_per_gb_kzt_snapshot=100,
                total_price_kzt_snapshot=100,
                created_at=created,
                decided_at=created + timedelta(minutes=25),
            )
        )
    # 5 instant rejections do not count toward accepted fast replies either.
    for _ in range(5):
        created = now - timedelta(minutes=30)
        db.add(
            MarketplaceListingRequest(
                listing_id=gb_listing.id,
                buyer_user_id=buyer_id,
                status="rejected",
                operator_slug_snapshot="altel",
                operator_name_snapshot="Altel",
                amount_gb_snapshot=Decimal("1"),
                price_per_gb_kzt_snapshot=100,
                total_price_kzt_snapshot=100,
                created_at=created,
                decided_at=created + timedelta(seconds=5),
            )
        )
    db.commit()

    res = client.get("/api/me/profile", headers=seller_h)
    assert res.status_code == 200
    badges = {b["key"]: b for b in res.json()["merit_badges"]}
    assert badges["fast_reply"]["earned"] is False
    assert badges["fast_reply"]["metric_label"] == "~25 мин"
    assert badges["top_rating"]["earned"] is False
    assert badges["top_rating"]["metric_label"] == "1 из 3 авторов"
    assert badges["deal_pro"]["earned"] is False
    assert badges["deal_pro"]["metric_label"] == "1 из 5 покупателей"
    assert badges["steady_family"]["earned"] is False
    assert badges["steady_family"]["metric_label"] == "0 из 45 дней"
    assert badges["multi_family"]["earned"] is False
    assert badges["multi_family"]["metric_label"] == "0 из 2 семей"


def test_profile_merit_badges_45d_tier1_and_multi_family(
    client: TestClient,
    db: Session,
) -> None:
    seller_h = _headers(700501, "family_pro", "Damir")
    seller_id = UUID(client.get("/api/me", headers=seller_h).json()["user"]["id"])

    svc = FamilyService(
        slug="netflix-standard",
        name="Netflix",
        variant=None,
        family_type="subscription",
        category="video",
        max_members=5,
        supported_periods=["monthly"],
        status="active",
        service_metadata={},
    )
    db.add(svc)
    db.flush()

    now = utcnow()
    for idx in range(2):
        db.add(
            Family(
                service_id=svc.id,
                owner_user_id=seller_id,
                family_type="subscription",
                period="monthly",
                max_members=5,
                active_members_count=2,
                total_price_kzt=4000,
                member_share_kzt=800,
                rounding_delta_kzt=0,
                payment_day=12 + idx,
                next_payment_date=date.today() + timedelta(days=6),
                status="active",
                is_search_visible=True,
                payment_proof_verified_at=now - timedelta(days=5),
                created_at=now - timedelta(days=50),
            )
        )
    db.commit()

    res = client.get("/api/me/profile", headers=seller_h)
    assert res.status_code == 200
    badges = {b["key"]: b for b in res.json()["merit_badges"]}
    assert badges["steady_family"]["earned"] is True
    assert badges["steady_family"]["level"] == 1
    assert badges["steady_family"]["title"] == "Надёжная семья"
    assert badges["steady_family"]["metric_label"] == "50 дн."
    assert badges["multi_family"]["earned"] is True
    assert badges["multi_family"]["title"] == "Надёжный семьянин"
    assert badges["multi_family"]["metric_label"] == "2 семьи"
    assert badges["early_adopter"]["earned"] is True
    assert badges["steady_family"]["max_level"] == 5
    assert badges["steady_family"]["milestones"] == [45, 90, 150, 240, 365]


def test_profile_early_adopter_cutoff_and_private_tracks(
    client: TestClient,
    db: Session,
    monkeypatch,
) -> None:
    seller_h = _headers(700601, "track_owner", "Alina")
    viewer_h = _headers(700602, "track_viewer", "Boris")
    client.get("/api/me", headers=viewer_h)
    me_res = client.get("/api/me/profile", headers=seller_h)
    assert me_res.status_code == 200
    me_body = me_res.json()
    assert len(me_body["personal_tracks"]) == 2
    assert {t["key"] for t in me_body["personal_tracks"]} == {"seller", "family"}
    assert "early_adopter" in {b["key"] for b in me_body["merit_badges"]}

    public_res = client.get(
        f"/api/profiles/{me_body['public_name']}", headers=viewer_h
    )
    assert public_res.status_code == 200
    assert public_res.json()["personal_tracks"] == []

    # Accounts created after launch cutoff do not earn early_adopter.
    monkeypatch.setenv("SUBSMARKET_EARLY_ADOPTER_CUTOFF", "2020-01-01T00:00:00Z")
    late_res = client.get("/api/me/profile", headers=seller_h)
    assert "early_adopter" not in {b["key"] for b in late_res.json()["merit_badges"]}


def test_pending_ratings_endpoint_lists_unrated_and_clears_after_rating(
    client: TestClient,
    db: Session,
) -> None:
    seller_h = _headers(700701, "pending_seller", "Sam")
    buyer_h = _headers(700702, "pending_buyer", "Alex")
    seller_me = client.get("/api/me", headers=seller_h).json()["user"]
    buyer_me = client.get("/api/me", headers=buyer_h).json()["user"]
    seller_id = UUID(seller_me["id"])
    buyer_id = UUID(buyer_me["id"])

    op = MarketplaceOperator(slug="activ", name="activ", is_active=True)
    db.add(op)
    db.flush()

    now = utcnow()
    listing = MarketplaceListing(
        seller_user_id=seller_id,
        operator_id=op.id,
        sale_mode="per_gb",
        price_per_gb_kzt=120,
        status="active",
        published_at=now,
        expires_at=now + timedelta(days=7),
    )
    db.add(listing)
    db.flush()

    req = MarketplaceListingRequest(
        listing_id=listing.id,
        buyer_user_id=buyer_id,
        operator_slug_snapshot="activ",
        operator_name_snapshot="activ",
        amount_gb_snapshot=5,
        price_per_gb_kzt_snapshot=120,
        total_price_kzt_snapshot=600,
        status="closed",
        outcome="sold",
        closed_at=now,
    )
    db.add(req)
    db.commit()

    before = client.get("/api/me/pending-ratings", headers=buyer_h)
    assert before.status_code == 200
    items = before.json()
    assert len(items) == 1
    assert items[0]["deal_kind"] == "marketplace_gb"
    assert items[0]["deal_id"] == str(req.id)
    assert items[0]["ratee_public_name"] == seller_me["public_name"]

    rated = client.post(
        f"/api/profiles/{seller_me['public_name']}/ratings",
        headers=buyer_h,
        json={"deal_kind": "marketplace_gb", "deal_id": str(req.id), "score": 5},
    )
    assert rated.status_code == 200

    after = client.get("/api/me/pending-ratings", headers=buyer_h)
    assert after.status_code == 200
    assert after.json() == []
