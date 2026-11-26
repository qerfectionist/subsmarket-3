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
from subsmarket.families.models import Family, FamilyMember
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
