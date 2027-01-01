"""The business transaction must be committed before the client sees a response.

FastAPI closes request-scoped ``yield`` dependencies after the response and the
background tasks. These tests use the real ``get_db`` on a file database with
separate connections, so a commit that comes too late is visible here.
"""

from __future__ import annotations

import ast
from collections.abc import Iterator
from datetime import timedelta
from pathlib import Path
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker

import subsmarket
from subsmarket.catalog.models import FamilyService
from subsmarket.core import database
from subsmarket.core.config import settings
from subsmarket.core.database import Base, kz_today
from subsmarket.families import moderation
from subsmarket.families.models import Family, FamilyPaymentProof
from subsmarket.identity.models import User
from subsmarket.main import app
from subsmarket.models import import_models

ADMIN_TELEGRAM_ID = 990001
OWNER_TELEGRAM_ID = 510001
OWNER_HEADERS = {
    "X-Dev-Telegram-User-Id": str(OWNER_TELEGRAM_ID),
    "X-Dev-Telegram-Username": "commit_owner",
    "X-Dev-Telegram-First-Name": "Owner",
    "X-Forwarded-For": "10.51.0.1",
}
TINY_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwAD"
    "hgGAWjR9awAAAABJRU5ErkJggg=="
)


@pytest.fixture()
def session_factory(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[sessionmaker[Session]]:
    import_models()
    engine = create_engine(f"sqlite:///{(tmp_path / 'commit.db').as_posix()}")
    Base.metadata.create_all(engine)
    factory = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    monkeypatch.setattr(database, "SessionLocal", factory)
    monkeypatch.setattr(moderation, "SessionLocal", factory)
    yield factory
    engine.dispose()


@pytest.fixture()
def client(session_factory: sessionmaker[Session]) -> TestClient:
    return TestClient(app, raise_server_exceptions=False)


@pytest.fixture()
def service_id(session_factory: sessionmaker[Session]) -> str:
    with session_factory() as db:
        service = FamilyService(
            slug="commit-order-service",
            name="Commit Order Service",
            variant="Premium",
            family_type="subscription",
            category="tests",
            subcategory=None,
            max_members=5,
            supported_periods=["monthly", "yearly"],
            status="active",
            service_metadata={},
        )
        db.add(service)
        db.commit()
        return str(service.id)


def _family_payload(service_id: str, **overrides: object) -> dict[str, object]:
    next_payment_date = kz_today() + timedelta(days=30)
    return {
        "service_id": service_id,
        "period": "monthly",
        "max_members": 4,
        "total_price_kzt": 4000,
        "payment_day": next_payment_date.day,
        "next_payment_date": next_payment_date.isoformat(),
        "payment_bank": "kaspi",
        "payment_phone": "+77001234567",
        **overrides,
    }


def test_failed_commit_is_not_reported_as_success(
    client: TestClient,
    session_factory: sessionmaker[Session],
    service_id: str,
) -> None:
    created = client.post(
        "/api/families", headers=OWNER_HEADERS, json=_family_payload(service_id)
    )
    assert created.status_code == 201, created.text
    with session_factory() as db:
        family_id = db.scalars(select(Family.id)).one()

    def fail_commit(_session: Session) -> None:
        raise RuntimeError("database connection lost during commit")

    event.listen(session_factory, "before_commit", fail_commit)
    try:
        response = client.patch(
            f"/api/families/{family_id}/description",
            headers=OWNER_HEADERS,
            json={"description": "Новое описание"},
        )
    finally:
        event.remove(session_factory, "before_commit", fail_commit)

    assert response.status_code == 500
    with session_factory() as db:
        family = db.get(Family, family_id)
        assert family is not None
        assert family.description is None


def test_yearly_family_request_notifies_moderators(
    client: TestClient,
    session_factory: sessionmaker[Session],
    service_id: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: list[dict[str, object]] = []

    class FakeTelegramApi:
        def send_photo(self, **kwargs: object) -> dict[str, object]:
            sent.append(kwargs)
            return {"photo": [{"file_id": "moderation_photo"}]}

    monkeypatch.setattr(moderation, "HttpTelegramApi", FakeTelegramApi)
    monkeypatch.setattr(settings, "telegram_bot_token", "1:test")
    monkeypatch.setattr(settings, "telegram_admin_ids", str(ADMIN_TELEGRAM_ID))

    assert client.get("/api/me", headers=OWNER_HEADERS).status_code == 200
    with session_factory() as db:
        owner = db.scalars(
            select(User).where(User.telegram_user_id == OWNER_TELEGRAM_ID)
        ).one()
        owner.is_trusted_organizer = True
        db.commit()

    proof = client.post(
        "/api/families/payment-proofs",
        headers=OWNER_HEADERS,
        json={"content_base64": TINY_PNG_B64, "content_type": "image/png"},
    )
    assert proof.status_code == 201, proof.text
    proof_id = proof.json()["id"]

    created = client.post(
        "/api/families",
        headers=OWNER_HEADERS,
        json=_family_payload(service_id, period="yearly", payment_proof_id=proof_id),
    )
    assert created.status_code == 201, created.text

    assert [call["chat_id"] for call in sent] == [ADMIN_TELEGRAM_ID]
    with session_factory() as db:
        family = db.scalars(select(Family)).one()
        assert family.status == "pending_review"
        assert str(family.id) in str(sent[0]["caption"])
        stored_proof = db.get(FamilyPaymentProof, UUID(proof_id))
        assert stored_proof is not None
        assert stored_proof.telegram_file_id == "moderation_photo"


def test_every_get_db_dependency_commits_before_the_response() -> None:
    """A plain ``Depends(get_db)`` would also open a second session per request."""
    source_root = Path(subsmarket.__file__).parent
    checked = 0
    offenders: list[str] = []
    for path in sorted(source_root.rglob("*.py")):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if not (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Name)
                and node.func.id == "Depends"
                and node.args
                and isinstance(node.args[0], ast.Name)
                and node.args[0].id == "get_db"
            ):
                continue
            checked += 1
            scopes = [
                keyword.value.value
                for keyword in node.keywords
                if keyword.arg == "scope" and isinstance(keyword.value, ast.Constant)
            ]
            if scopes != ["function"]:
                offenders.append(f"{path.relative_to(source_root)}:{node.lineno}")

    assert checked > 0
    assert offenders == [], 'Use Depends(get_db, scope="function")'
