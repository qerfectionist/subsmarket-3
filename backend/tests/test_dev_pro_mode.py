from __future__ import annotations

from collections.abc import Iterator
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from subsmarket.catalog.models import FamilyService
from subsmarket.core.config import settings
from subsmarket.core.database import Base, get_auth_db, get_db, kz_today
from subsmarket.core.rate_limit import reset_rate_limiter
from subsmarket.main import app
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
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with session_factory() as session:
        yield session
    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture()
def client(db: Session, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setattr(settings, "app_env", "development")
    monkeypatch.setattr(settings, "dev_auth_enabled", True)
    reset_rate_limiter()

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
        reset_rate_limiter()


def _seed_service(db: Session) -> FamilyService:
    service = FamilyService(
        slug="youtube-premium",
        name="YouTube Premium Family",
        family_type="subscription",
        category="video",
        status="active",
        max_members=6,
        supported_periods=["monthly"],
    )
    db.add(service)
    db.commit()
    return service


def _owner_headers(*, pro_mode: bool = False) -> dict[str, str]:
    headers = {
        "X-Dev-Telegram-User-Id": "200001",
        "X-Dev-Telegram-Username": "demo_owner",
        "X-Dev-Telegram-First-Name": "Demo Owner",
    }
    if pro_mode:
        headers["X-Dev-Pro-Mode"] = "1"
    return headers


def _family_payload(service: FamilyService) -> dict[str, object]:
    next_date = kz_today() + timedelta(days=10)
    return {
        "service_id": str(service.id),
        "period": "monthly",
        "max_members": 4,
        "total_price_kzt": 2600,
        "payment_day": next_date.day,
        "next_payment_date": next_date.isoformat(),
        "payment_bank": "kaspi",
        "payment_phone": "+77011234567",
        "payment_recipient_name": "Demo Owner",
        "is_search_visible": True,
    }


def test_dev_pro_mode_allows_unlimited_families_and_one_click_delete(
    client: TestClient,
    db: Session,
) -> None:
    service = _seed_service(db)
    payload = _family_payload(service)

    created_ids: list[str] = []
    for _ in range(4):
        resp = client.post(
            "/api/families",
            json=payload,
            headers=_owner_headers(pro_mode=True),
        )
        assert resp.status_code == 201, resp.text
        created_ids.append(resp.json()["family"]["id"])

    # Without X-Dev-Pro-Mode the standard active family limit still applies.
    blocked = client.post(
        "/api/families",
        json=payload,
        headers=_owner_headers(pro_mode=False),
    )
    assert blocked.status_code == 409
    assert blocked.json()["detail"] == "OWNER_OPEN_RECRUITMENT_LIMIT_REACHED"

    # 1-click delete removes a single family cleanly.
    delete_one = client.delete(
        f"/api/dev/families/{created_ids[0]}",
        headers=_owner_headers(pro_mode=True),
    )
    assert delete_one.status_code == 200
    assert delete_one.json() == {"deleted": 1}

    # Bulk delete wipes the remaining 3 families.
    delete_all = client.post(
        "/api/dev/families/delete-all",
        headers=_owner_headers(pro_mode=True),
    )
    assert delete_all.status_code == 200
    assert delete_all.json() == {"families": 3}


def test_dev_pro_mode_disabled_outside_dev_auth(
    client: TestClient,
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    service = _seed_service(db)
    resp = client.post(
        "/api/families",
        json=_family_payload(service),
        headers=_owner_headers(pro_mode=True),
    )
    assert resp.status_code == 201
    family_id = resp.json()["family"]["id"]

    monkeypatch.setattr(settings, "dev_auth_enabled", False)
    blocked_delete = client.delete(f"/api/dev/families/{family_id}")
    assert blocked_delete.status_code == 404
