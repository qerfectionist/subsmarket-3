from __future__ import annotations

from collections.abc import Iterator
from datetime import datetime, timedelta
from decimal import Decimal
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from subsmarket.core.database import Base, get_auth_db, get_db, utcnow
from subsmarket.main import app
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
def tele2(db: Session) -> MarketplaceOperator:
    operator = MarketplaceOperator(
        slug="tele2",
        name="Tele2",
        is_active=True,
        min_lot_gb=Decimal("1.00"),
        max_lot_gb=Decimal("50.00"),
        amount_step_gb=Decimal("1.00"),
        validity_days=7,
        source_url="https://new.tele2.kz/new/transfer-resources",
        verified_at=utcnow(),
    )
    db.add(operator)
    db.commit()
    db.refresh(operator)
    return operator


def auth_headers(user_id: int, username: str) -> dict[str, str]:
    return {
        "X-Dev-Telegram-User-Id": str(user_id),
        "X-Dev-Telegram-Username": username,
        "X-Dev-Telegram-First-Name": username,
        "X-Forwarded-For": f"10.70.{user_id % 250}.{(user_id * 7) % 250}",
    }


def listing_payload(*, price_per_gb: int = 100) -> dict[str, object]:
    return {
        "operator_slug": "tele2",
        "price_per_gb_kzt": price_per_gb,
        "description": "Переведу после согласования в Telegram",
    }


def create_listing(
    client: TestClient,
    headers: dict[str, str],
    *,
    price_per_gb: int = 100,
    key: str | None = None,
) -> dict[str, object]:
    request_headers = dict(headers)
    if key:
        request_headers["Idempotency-Key"] = key
    response = client.post(
        "/api/marketplace/listings",
        headers=request_headers,
        json=listing_payload(price_per_gb=price_per_gb),
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_listing_lives_seven_days_edits_do_not_bump_and_renewal_republishes(
    client: TestClient,
    db: Session,
    tele2: MarketplaceOperator,
) -> None:
    seller = auth_headers(710071, "publication_seller")
    before_create = utcnow()
    listing = create_listing(client, seller)
    expires_at = datetime.fromisoformat(str(listing["expires_at"]))
    assert before_create + timedelta(days=6, hours=23) < expires_at
    assert expires_at < before_create + timedelta(days=7, minutes=1)
    published_at = datetime.fromisoformat(str(listing["published_at"]))

    edited = client.patch(
        f"/api/marketplace/listings/{listing['id']}",
        headers=seller,
        json={"description": "Новое описание", "price_per_gb_kzt": 130},
    )
    assert edited.status_code == 200
    assert datetime.fromisoformat(edited.json()["published_at"]).replace(
        tzinfo=None
    ) == published_at.replace(tzinfo=None)
    assert edited.json()["can_renew"] is False

    too_early = client.post(
        f"/api/marketplace/listings/{listing['id']}/renew", headers=seller
    )
    assert too_early.status_code == 409
    assert too_early.json()["detail"] == "MARKETPLACE_LISTING_RENEW_TOO_EARLY"

    stored = db.get(MarketplaceListing, UUID(str(listing["id"])))
    assert stored is not None
    stored.expires_at = utcnow() + timedelta(hours=12)
    db.commit()
    renewable = client.get(f"/api/marketplace/listings/{listing['id']}", headers=seller)
    assert renewable.status_code == 200
    assert renewable.json()["can_renew"] is True

    renewed = client.post(
        f"/api/marketplace/listings/{listing['id']}/renew", headers=seller
    )
    assert renewed.status_code == 200
    assert datetime.fromisoformat(renewed.json()["published_at"]).replace(
        tzinfo=None
    ) > published_at.replace(tzinfo=None)
    renewed_expiry = datetime.fromisoformat(renewed.json()["expires_at"])
    assert utcnow() + timedelta(days=6, hours=23) < renewed_expiry
    assert renewed_expiry < utcnow() + timedelta(days=7, minutes=1)


def test_price_insight_uses_other_sellers_active_listings(
    client: TestClient,
    db: Session,
    tele2: MarketplaceOperator,
) -> None:
    requester = auth_headers(710081, "price_requester")
    for index, price in enumerate((100, 120, 140, 160, 180), start=1):
        create_listing(
            client,
            auth_headers(710081 + index, f"price_seller_{index}"),
            price_per_gb=price,
        )
    insight = client.get(
        "/api/marketplace/price-insight?operator=tele2", headers=requester
    )
    assert insight.json() == {
        "operator_slug": "tele2",
        "sample_size": 5,
        "median_price_per_gb_kzt": 140,
        "typical_min_price_per_gb_kzt": 120,
        "typical_max_price_per_gb_kzt": 160,
    }
    first = db.scalar(
        select(MarketplaceListing).order_by(MarketplaceListing.created_at.asc())
    )
    assert first is not None
    first.status = "paused"
    db.commit()
    reduced = client.get(
        "/api/marketplace/price-insight?operator=tele2", headers=requester
    ).json()
    assert reduced["sample_size"] == 4
    assert reduced["median_price_per_gb_kzt"] is None


def test_listing_view_counter_deduplicates_buyers_and_ignores_owner(
    client: TestClient,
    tele2: MarketplaceOperator,
) -> None:
    seller = auth_headers(710091, "views_gb_seller")
    buyer_one = auth_headers(710092, "views_gb_buyer1")
    buyer_two = auth_headers(710093, "views_gb_buyer2")
    listing = create_listing(client, seller, key="views-gb-create")
    listing_id = listing["id"]

    # Owner viewing own listing never increments views_count.
    for _ in range(2):
        owner_view = client.get(
            f"/api/marketplace/listings/{listing_id}", headers=seller
        )
        assert owner_view.status_code == 200
        assert owner_view.json()["views_count"] == 0

    # Repeated GETs from the same buyer count as 1 unique view and stay hidden to buyer.
    for _ in range(3):
        first_buyer_view = client.get(
            f"/api/marketplace/listings/{listing_id}", headers=buyer_one
        )
        assert first_buyer_view.status_code == 200
        assert first_buyer_view.json()["views_count"] == 0

    second_buyer_view = client.get(
        f"/api/marketplace/listings/{listing_id}", headers=buyer_two
    )
    assert second_buyer_view.status_code == 200

    owner_after = client.get(
        f"/api/marketplace/listings/{listing_id}", headers=seller
    )
    assert owner_after.status_code == 200
    assert owner_after.json()["views_count"] == 2


def test_gb_max_gb_can_only_decrease_and_auto_depletes_on_sold(
    client: TestClient,
    db: Session,
    tele2: MarketplaceOperator,
) -> None:
    seller = auth_headers(710095, "deplete_seller")
    buyer_one = auth_headers(710096, "deplete_buyer1")
    buyer_two = auth_headers(710097, "deplete_buyer2")
    buyer_three = auth_headers(710098, "deplete_buyer3")

    created = client.post(
        "/api/marketplace/listings",
        headers={**seller, "Idempotency-Key": "deplete-create"},
        json={
            "operator_slug": "tele2",
            "sale_mode": "per_gb",
            "price_per_gb_kzt": 100,
            "max_gb": 10,
        },
    )
    assert created.status_code == 201, created.text
    listing_id = created.json()["id"]

    inc = client.patch(
        f"/api/marketplace/listings/{listing_id}",
        headers=seller,
        json={"max_gb": 15},
    )
    assert inc.status_code == 409
    assert inc.json()["detail"] == "MARKETPLACE_MAX_GB_INCREASE_FORBIDDEN"

    unlimited = client.patch(
        f"/api/marketplace/listings/{listing_id}",
        headers=seller,
        json={"max_gb": None},
    )
    assert unlimited.status_code == 409
    assert unlimited.json()["detail"] == "MARKETPLACE_MAX_GB_INCREASE_FORBIDDEN"

    dec = client.patch(
        f"/api/marketplace/listings/{listing_id}",
        headers=seller,
        json={"max_gb": 8},
    )
    assert dec.status_code == 200
    assert dec.json()["max_gb"] == 8

    req1 = client.post(
        f"/api/marketplace/listings/{listing_id}/requests",
        headers=buyer_one,
        json={"amount_gb": "5"},
    ).json()
    req2 = client.post(
        f"/api/marketplace/listings/{listing_id}/requests",
        headers=buyer_two,
        json={"amount_gb": "6"},
    ).json()

    assert (
        client.post(
            f"/api/marketplace/requests/{req1['id']}/accept", headers=seller
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/marketplace/requests/{req1['id']}/close",
            headers=seller,
            json={"outcome": "sold"},
        ).status_code
        == 200
    )

    after_first = client.get(
        f"/api/marketplace/listings/{listing_id}", headers=seller
    ).json()
    assert after_first["status"] == "active"
    assert after_first["max_gb"] == 3
    assert db.get(MarketplaceListingRequest, UUID(req2["id"])).status == "expired"

    req3 = client.post(
        f"/api/marketplace/listings/{listing_id}/requests",
        headers=buyer_three,
        json={"amount_gb": "3"},
    ).json()
    assert (
        client.post(
            f"/api/marketplace/requests/{req3['id']}/accept", headers=seller
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/marketplace/requests/{req3['id']}/close",
            headers=seller,
            json={"outcome": "sold"},
        ).status_code
        == 200
    )

    exhausted = client.get(
        f"/api/marketplace/listings/{listing_id}", headers=seller
    ).json()
    assert exhausted["status"] == "archived"


def test_gb_bundle_listing_exact_amount_locked_volume_and_auto_archive(
    client: TestClient,
    db: Session,
    tele2: MarketplaceOperator,
) -> None:
    seller = auth_headers(710101, "bundle_seller")
    buyer_one = auth_headers(710102, "bundle_buyer1")
    buyer_two = auth_headers(710103, "bundle_buyer2")

    created = client.post(
        "/api/marketplace/listings",
        headers={**seller, "Idempotency-Key": "bundle-create"},
        json={
            "operator_slug": "tele2",
            "sale_mode": "bundle",
            "bundle_price_kzt": 500,
            "max_gb": 10,
        },
    )
    assert created.status_code == 201, created.text
    listing = created.json()
    listing_id = listing["id"]
    assert listing["sale_mode"] == "bundle"
    assert listing["bundle_price_kzt"] == 500
    assert listing["price_per_gb_kzt"] == 50
    assert listing["max_gb"] == 10

    mode_change = client.patch(
        f"/api/marketplace/listings/{listing_id}",
        headers=seller,
        json={"sale_mode": "per_gb"},
    )
    assert mode_change.status_code == 409
    assert mode_change.json()["detail"] == "MARKETPLACE_LISTING_SALE_MODE_IMMUTABLE"

    vol_change = client.patch(
        f"/api/marketplace/listings/{listing_id}",
        headers=seller,
        json={"max_gb": 5},
    )
    assert vol_change.status_code == 409
    assert vol_change.json()["detail"] == "MARKETPLACE_BUNDLE_AMOUNT_IMMUTABLE"

    price_change = client.patch(
        f"/api/marketplace/listings/{listing_id}",
        headers=seller,
        json={"bundle_price_kzt": 600},
    )
    assert price_change.status_code == 200
    assert price_change.json()["bundle_price_kzt"] == 600
    assert price_change.json()["price_per_gb_kzt"] == 60

    partial = client.post(
        f"/api/marketplace/listings/{listing_id}/requests",
        headers=buyer_one,
        json={"amount_gb": "5"},
    )
    assert partial.status_code == 422
    assert partial.json()["detail"] == "MARKETPLACE_BUNDLE_EXACT_AMOUNT_REQUIRED"

    req1 = client.post(
        f"/api/marketplace/listings/{listing_id}/requests",
        headers=buyer_one,
        json={"amount_gb": "10"},
    )
    assert req1.status_code == 201
    assert req1.json()["total_price_kzt"] == 600
    req2 = client.post(
        f"/api/marketplace/listings/{listing_id}/requests",
        headers=buyer_two,
        json={"amount_gb": "10"},
    ).json()

    assert (
        client.post(
            f"/api/marketplace/requests/{req1.json()['id']}/accept", headers=seller
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/marketplace/requests/{req1.json()['id']}/close",
            headers=seller,
            json={"outcome": "sold"},
        ).status_code
        == 200
    )
    after = client.get(
        f"/api/marketplace/listings/{listing_id}", headers=seller
    ).json()
    assert after["status"] == "archived"
    assert db.get(MarketplaceListingRequest, UUID(req2["id"])).status == "expired"
