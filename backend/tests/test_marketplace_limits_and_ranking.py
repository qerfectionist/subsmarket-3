from __future__ import annotations

from collections.abc import Iterator
from datetime import timedelta
from decimal import Decimal
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from subsmarket.core.database import Base, get_auth_db, get_db, utcnow
from subsmarket.identity.models import User, UserRating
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


@pytest.fixture()
def operators(db: Session) -> tuple[MarketplaceOperator, MarketplaceOperator]:
    tele2 = MarketplaceOperator(
        slug="tele2",
        name="Tele2",
        is_active=True,
        min_lot_gb=Decimal("1.00"),
        max_lot_gb=Decimal("50.00"),
        amount_step_gb=Decimal("1.00"),
        validity_days=7,
        verified_at=utcnow(),
    )
    activ = MarketplaceOperator(
        slug="activ",
        name="activ",
        is_active=True,
        min_lot_gb=Decimal("1.00"),
        max_lot_gb=Decimal("20.00"),
        amount_step_gb=Decimal("1.00"),
        validity_days=7,
        verified_at=utcnow(),
    )
    db.add_all([tele2, activ])
    db.commit()
    return tele2, activ


@pytest.fixture()
def chatgpt_service(db: Session) -> MarketplaceAccountService:
    svc = MarketplaceAccountService(
        slug="chatgpt",
        name="ChatGPT",
        is_active=True,
    )
    db.add(svc)
    db.commit()
    db.refresh(svc)
    return svc


def _headers(uid: int, username: str) -> dict[str, str]:
    return {
        "X-Dev-Telegram-User-Id": str(uid),
        "X-Dev-Telegram-Username": username,
        "X-Dev-Telegram-First-Name": username,
        "X-Forwarded-For": f"10.88.{uid % 250}.{(uid * 13) % 250}",
    }


def test_gb_allows_three_distinct_formats_per_operator_and_blocks_duplicates(
    client: TestClient,
    operators: tuple[MarketplaceOperator, MarketplaceOperator],
) -> None:
    seller = _headers(880001, "gb_multi_seller")

    # 1. Per-GB storefront on tele2
    r1 = client.post(
        "/api/marketplace/listings",
        headers=seller,
        json={"operator_slug": "tele2", "sale_mode": "per_gb", "price_per_gb_kzt": 150},
    )
    assert r1.status_code == 201, r1.text

    # Duplicate per-GB on same operator is blocked
    r1_dup = client.post(
        "/api/marketplace/listings",
        headers=seller,
        json={"operator_slug": "tele2", "sale_mode": "per_gb", "price_per_gb_kzt": 140},
    )
    assert r1_dup.status_code == 409
    assert r1_dup.json()["detail"] == "MARKETPLACE_OPERATOR_PER_GB_EXISTS"

    # 2. Bundle 5 GB on tele2
    r2 = client.post(
        "/api/marketplace/listings",
        headers=seller,
        json={
            "operator_slug": "tele2",
            "sale_mode": "bundle",
            "max_gb": 5,
            "bundle_price_kzt": 600,
        },
    )
    assert r2.status_code == 201, r2.text

    # Duplicate bundle 5 GB on same operator is blocked
    r2_dup = client.post(
        "/api/marketplace/listings",
        headers=seller,
        json={
            "operator_slug": "tele2",
            "sale_mode": "bundle",
            "max_gb": 5,
            "bundle_price_kzt": 550,
        },
    )
    assert r2_dup.status_code == 409
    assert r2_dup.json()["detail"] == "MARKETPLACE_OPERATOR_BUNDLE_EXISTS"

    # 3. Bundle 10 GB on tele2 (3rd slot)
    r3 = client.post(
        "/api/marketplace/listings",
        headers=seller,
        json={
            "operator_slug": "tele2",
            "sale_mode": "bundle",
            "max_gb": 10,
            "bundle_price_kzt": 1050,
        },
    )
    assert r3.status_code == 201, r3.text

    # 4th listing on tele2 hits per-operator cap (3)
    r4 = client.post(
        "/api/marketplace/listings",
        headers=seller,
        json={
            "operator_slug": "tele2",
            "sale_mode": "bundle",
            "max_gb": 20,
            "bundle_price_kzt": 2000,
        },
    )
    assert r4.status_code == 409
    assert r4.json()["detail"] == "MARKETPLACE_OPERATOR_LISTINGS_LIMIT_REACHED"

    # Another operator (activ) still has its own 3 slots
    r_activ = client.post(
        "/api/marketplace/listings",
        headers=seller,
        json={"operator_slug": "activ", "sale_mode": "per_gb", "price_per_gb_kzt": 140},
    )
    assert r_activ.status_code == 201, r_activ.text


def test_accounts_block_duplicate_terms_but_allow_different_periods_and_deliveries(
    client: TestClient,
    chatgpt_service: MarketplaceAccountService,
) -> None:
    seller = _headers(880010, "acc_dedup_seller")

    base = {
        "service_slug": "chatgpt",
        "plan_code": "plus",
        "period_months": 1,
        "delivery": "own_account",
        "price_kzt": 7500,
    }
    created = client.post(
        "/api/marketplace/accounts/listings", headers=seller, json=base
    )
    assert created.status_code == 201

    # Exact same (service, plan, period, delivery) -> 409
    dup = client.post(
        "/api/marketplace/accounts/listings",
        headers=seller,
        json={**base, "price_kzt": 7000},
    )
    assert dup.status_code == 409
    assert dup.json()["detail"] == "ACCOUNT_LISTING_DUPLICATE_EXISTS"

    # Different delivery -> allowed
    r_ready = client.post(
        "/api/marketplace/accounts/listings",
        headers=seller,
        json={**base, "delivery": "ready_account", "price_kzt": 6500},
    )
    assert r_ready.status_code == 201, r_ready.text

    # Different period -> allowed
    r_3m = client.post(
        "/api/marketplace/accounts/listings",
        headers=seller,
        json={**base, "period_months": 3, "price_kzt": 20000},
    )
    assert r_3m.status_code == 201, r_3m.text


def test_gb_equal_price_ranking_prefers_responsive_and_high_rated(
    client: TestClient,
    db: Session,
    operators: tuple[MarketplaceOperator, MarketplaceOperator],
) -> None:
    buyer = _headers(880100, "rank_buyer")
    cheap = _headers(880101, "cheap_seller")
    top_trusted = _headers(880102, "top_trusted")
    newbie = _headers(880103, "newbie_seller")
    low_rated = _headers(880104, "low_rated")
    sleeper = _headers(880105, "sleeper_seller")

    # Create in reverse quality order so published_at DESC would rank sleeper first.
    id_cheap = client.post(
        "/api/marketplace/listings",
        headers=cheap,
        json={"operator_slug": "tele2", "price_per_gb_kzt": 90},
    ).json()["id"]
    id_trusted = client.post(
        "/api/marketplace/listings",
        headers=top_trusted,
        json={"operator_slug": "tele2", "price_per_gb_kzt": 100},
    ).json()["id"]
    id_newbie = client.post(
        "/api/marketplace/listings",
        headers=newbie,
        json={"operator_slug": "tele2", "price_per_gb_kzt": 100},
    ).json()["id"]
    id_low = client.post(
        "/api/marketplace/listings",
        headers=low_rated,
        json={"operator_slug": "tele2", "price_per_gb_kzt": 100},
    ).json()["id"]
    id_sleeper = client.post(
        "/api/marketplace/listings",
        headers=sleeper,
        json={"operator_slug": "tele2", "price_per_gb_kzt": 100},
    ).json()["id"]

    # Ensure distinct published_at with sleeper newest
    now = utcnow()
    for offset, lid in enumerate([id_cheap, id_trusted, id_newbie, id_low, id_sleeper]):
        row = db.get(MarketplaceListing, UUID(lid))
        assert row is not None
        row.published_at = now - timedelta(minutes=50 - offset * 5)

    # Seed buyer & ratings
    client.get("/api/marketplace/listings", headers=buyer)
    users = {
        u.username: u
        for u in db.scalars(select(User)).all()
        if u.username is not None
    }
    db.add_all(
        [
            UserRating(
                rater_user_id=users["rank_buyer"].id,
                ratee_user_id=users["top_trusted"].id,
                deal_kind="marketplace_gb",
                deal_id=UUID(id_trusted),
                score=5,
            ),
            UserRating(
                rater_user_id=users["rank_buyer"].id,
                ratee_user_id=users["low_rated"].id,
                deal_kind="marketplace_gb",
                deal_id=UUID(id_low),
                score=2,
            ),
            UserRating(
                rater_user_id=users["rank_buyer"].id,
                ratee_user_id=users["sleeper_seller"].id,
                deal_kind="marketplace_gb",
                deal_id=UUID(id_sleeper),
                score=5,
            ),
        ]
    )
    # Give sleeper 2 recent expired (unanswered) requests
    for idx in range(2):
        db.add(
            MarketplaceListingRequest(
                listing_id=UUID(id_sleeper),
                buyer_user_id=users["rank_buyer"].id,
                operator_slug_snapshot="tele2",
                operator_name_snapshot="Tele2",
                amount_gb_snapshot=Decimal("5.00"),
                price_per_gb_kzt_snapshot=100,
                total_price_kzt_snapshot=500,
                status="expired",
                created_at=now - timedelta(hours=idx + 2),
                decided_at=now - timedelta(hours=idx + 1),
            )
        )
    db.commit()

    expected = [id_cheap, id_trusted, id_newbie, id_low, id_sleeper]
    full = client.get(
        "/api/marketplace/listings?operator=tele2&sort=price_asc&limit=10",
        headers=buyer,
    )
    assert full.status_code == 200
    assert [item["id"] for item in full.json()["items"]] == expected

    # Verify keyset pagination page-by-page (limit=1) yields exact same order
    paged: list[str] = []
    cursor: str | None = None
    for _ in range(10):
        url = "/api/marketplace/listings?operator=tele2&sort=price_asc&limit=1"
        if cursor:
            url += f"&cursor={cursor}"
        resp = client.get(url, headers=buyer)
        assert resp.status_code == 200
        body = resp.json()
        paged.extend(item["id"] for item in body["items"])
        cursor = body["next_cursor"]
        if not cursor:
            break
    assert paged == expected


def test_accounts_equal_price_ranking_demotes_unresponsive_sellers(
    client: TestClient,
    db: Session,
    chatgpt_service: MarketplaceAccountService,
) -> None:
    buyer = _headers(880200, "acc_rank_buyer")
    good = _headers(880201, "acc_good")
    sleeper = _headers(880202, "acc_sleeper")

    payload = {
        "service_slug": "chatgpt",
        "plan_code": "plus",
        "period_months": 1,
        "delivery": "own_account",
        "price_kzt": 7500,
    }
    id_good = client.post(
        "/api/marketplace/accounts/listings", headers=good, json=payload
    ).json()["id"]
    id_sleeper = client.post(
        "/api/marketplace/accounts/listings", headers=sleeper, json=payload
    ).json()["id"]

    now = utcnow()
    row_good = db.get(MarketplaceAccountListing, UUID(id_good))
    row_sleeper = db.get(MarketplaceAccountListing, UUID(id_sleeper))
    assert row_good is not None and row_sleeper is not None
    # Sleeper is newer, so naive published_at DESC would rank sleeper first
    row_good.published_at = now - timedelta(hours=2)
    row_sleeper.published_at = now - timedelta(minutes=5)

    client.get("/api/marketplace/accounts/listings", headers=buyer)
    users = {
        u.username: u
        for u in db.scalars(select(User)).all()
        if u.username is not None
    }
    db.add(
        MarketplaceAccountRequest(
            listing_id=UUID(id_sleeper),
            buyer_user_id=users["acc_rank_buyer"].id,
            service_slug_snapshot="chatgpt",
            service_name_snapshot="ChatGPT",
            title_snapshot="ChatGPT Plus · 1 мес",
            price_kzt_snapshot=7500,
            status="expired",
            created_at=now - timedelta(hours=3),
            decided_at=now - timedelta(hours=2),
        )
    )
    db.commit()

    resp = client.get(
        "/api/marketplace/accounts/listings?service=chatgpt&sort=price_asc&limit=10",
        headers=buyer,
    )
    assert resp.status_code == 200
    assert [item["id"] for item in resp.json()["items"]] == [id_good, id_sleeper]
