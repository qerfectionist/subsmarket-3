from __future__ import annotations

from collections.abc import Iterator
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from subsmarket.core.database import Base, get_auth_db, get_db, utcnow
from subsmarket.main import app
from subsmarket.marketplace.account_models import (
    MarketplaceAccountListing,
    MarketplaceAccountRequest,
    MarketplaceAccountService,
)
from subsmarket.marketplace.jobs import expire_marketplace_requests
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


def _headers(tg_id: int, username: str) -> dict[str, str]:
    return {
        "X-Dev-Telegram-User-Id": str(tg_id),
        "X-Dev-Telegram-Username": username,
        "X-Dev-Telegram-First-Name": username,
    }


def test_gb_request_expires_after_15_minutes_and_allows_reapply(
    client: TestClient, db: Session
) -> None:
    operator = MarketplaceOperator(slug="tele2-exp", name="Tele2", is_active=True)
    db.add(operator)
    db.commit()

    seller = _headers(62001, "gb_seller_exp")
    buyer = _headers(62002, "gb_buyer_exp")

    created_listing = client.post(
        "/api/marketplace/listings",
        headers={**seller, "Idempotency-Key": "gb-exp-list"},
        json={
            "operator_slug": "tele2-exp",
            "sale_mode": "per_gb",
            "price_per_gb_kzt": 120,
            "max_gb": 10,
        },
    )
    assert created_listing.status_code == 201, created_listing.text
    listing_id = created_listing.json()["id"]

    created_req = client.post(
        f"/api/marketplace/listings/{listing_id}/requests",
        headers={**buyer, "Idempotency-Key": "gb-exp-req-1"},
        json={"amount_gb": 5},
    )
    assert created_req.status_code == 201, created_req.text
    req_body = created_req.json()
    assert req_body["status"] == "pending"
    assert req_body["expires_at"] is not None

    # Age request by 16 minutes (> 15m TTL)
    row = db.query(MarketplaceListingRequest).one()
    row.created_at = utcnow() - timedelta(minutes=16)
    db.commit()

    # Read API immediately surfaces it as expired and excludes it from pending summary
    buyer_list = client.get(
        "/api/marketplace/requests/me", params={"role": "buyer"}, headers=buyer
    )
    assert buyer_list.status_code == 200
    assert buyer_list.json()["items"][0]["status"] == "expired"

    summary = client.get("/api/marketplace/actions/me", headers=seller)
    assert summary.status_code == 200
    assert summary.json()["pending_sales_requests"] == 0

    # Seller cannot accept an expired request; rejecting stays side-effect-free
    # because HTTPException rolls back get_db (scheduler/reapply own persistence).
    accept = client.post(
        f"/api/marketplace/requests/{row.id}/accept",
        headers={**seller, "Idempotency-Key": "gb-exp-accept"},
    )
    assert accept.status_code == 409

    db.refresh(row)
    assert row.status == "pending"

    # Buyer can reapply right away (which cleanly retires the stale row in the
    # same committed transaction).
    reapply = client.post(
        f"/api/marketplace/listings/{listing_id}/requests",
        headers={**buyer, "Idempotency-Key": "gb-exp-req-2"},
        json={"amount_gb": 5},
    )
    assert reapply.status_code == 201, reapply.text
    assert reapply.json()["status"] == "pending"


def test_account_request_expires_after_1_hour_and_job_marks_expired(
    client: TestClient, db: Session
) -> None:
    service = MarketplaceAccountService(slug="chatgpt", name="ChatGPT", is_active=True)
    db.add(service)
    db.commit()

    seller = _headers(62003, "acc_seller_exp")
    buyer = _headers(62004, "acc_buyer_exp")

    created_listing = client.post(
        "/api/marketplace/accounts/listings",
        headers={**seller, "Idempotency-Key": "acc-exp-list"},
        json={
            "service_slug": "chatgpt",
            "plan_code": "plus",
            "period_months": 1,
            "delivery": "own_account",
            "price_kzt": 4500,
        },
    )
    assert created_listing.status_code == 201, created_listing.text
    listing_id = created_listing.json()["id"]

    created_req = client.post(
        f"/api/marketplace/accounts/listings/{listing_id}/requests",
        headers={**buyer, "Idempotency-Key": "acc-exp-req-1"},
    )
    assert created_req.status_code == 201, created_req.text
    assert created_req.json()["expires_at"] is not None

    # After 20 minutes an account request is still pending (TTL is 60 minutes)
    row = db.query(MarketplaceAccountRequest).one()
    row.created_at = utcnow() - timedelta(minutes=20)
    db.commit()
    still_pending = client.get(
        "/api/marketplace/accounts/requests/me", params={"role": "buyer"}, headers=buyer
    )
    assert still_pending.json()["items"][0]["status"] == "pending"

    # After 61 minutes accepting returns 409 cleanly without a rolled-back write,
    # and the background job still expires the row and notifies the buyer.
    row.created_at = utcnow() - timedelta(minutes=61)
    db.commit()
    accept_expired = client.post(
        f"/api/marketplace/accounts/requests/{row.id}/accept",
        headers={**seller, "Idempotency-Key": "acc-exp-accept"},
    )
    assert accept_expired.status_code == 409
    db.refresh(row)
    assert row.status == "pending"

    expired_count, notif_count = expire_marketplace_requests(db)
    db.commit()
    assert expired_count == 1
    assert notif_count == 1

    db.refresh(row)
    assert row.status == "expired"
    assert row.decided_at is not None

    # Buyer can immediately reapply after expiry
    reapply = client.post(
        f"/api/marketplace/accounts/listings/{listing_id}/requests",
        headers={**buyer, "Idempotency-Key": "acc-exp-req-2"},
    )
    assert reapply.status_code == 201, reapply.text
    assert db.query(MarketplaceListing).count() == 0
    assert db.query(MarketplaceAccountListing).count() == 1
