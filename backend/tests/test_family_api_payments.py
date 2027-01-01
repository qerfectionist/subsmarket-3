from __future__ import annotations

from collections.abc import Iterator
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from subsmarket.catalog.models import FamilyService
from subsmarket.core.database import Base, get_auth_db, get_db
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
def service(db: Session) -> FamilyService:
    item = FamilyService(
        slug="api-family-service",
        name="API Family Service",
        variant="Premium",
        family_type="subscription",
        category="tests",
        subcategory=None,
        max_members=5,
        supported_periods=["monthly"],
        status="active",
        service_metadata={},
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


def auth_headers(user_id: int, username: str, first_name: str) -> dict[str, str]:
    return {
        "X-Dev-Telegram-User-Id": str(user_id),
        "X-Dev-Telegram-Username": username,
        "X-Dev-Telegram-First-Name": first_name,
        "X-Forwarded-For": (
            f"10.{(user_id // 65536) % 256}.{(user_id // 256) % 256}.{user_id % 256}"
        ),
    }


def family_payload(
    service: FamilyService,
    *,
    max_members: int = 4,
    total_price_kzt: int = 4000,
    payment_phone: str = "+77001234567",
) -> dict[str, object]:
    return {
        "service_id": str(service.id),
        "period": "monthly",
        "max_members": max_members,
        "total_price_kzt": total_price_kzt,
        "payment_day": 15,
        "next_payment_date": (date.today() + timedelta(days=30)).isoformat(),
        "payment_bank": "kaspi",
        "payment_phone": payment_phone,
    }


def create_family_via_api(
    client: TestClient,
    service: FamilyService,
    owner_headers: dict[str, str],
    *,
    max_members: int = 4,
    total_price_kzt: int = 4000,
) -> str:
    tg_id = int(owner_headers.get("X-Dev-Telegram-User-Id", "1234567"))
    owner_phone = f"+7700{tg_id % 10_000_000:07d}"
    response = client.post(
        "/api/families",
        headers=owner_headers,
        json=family_payload(
            service,
            max_members=max_members,
            total_price_kzt=total_price_kzt,
            payment_phone=owner_phone,
        ),
    )
    assert response.status_code == 201
    return str(response.json()["family"]["id"])


def approve_member_via_api(
    client: TestClient,
    *,
    family_id: str,
    owner_headers: dict[str, str],
    member_headers: dict[str, str],
) -> str:
    request_response = client.post(
        f"/api/families/{family_id}/requests",
        headers=member_headers,
    )
    assert request_response.status_code == 201
    approve_response = client.post(
        f"/api/families/requests/{request_response.json()['id']}/approve",
        headers=owner_headers,
    )
    assert approve_response.status_code == 200
    members_response = client.get(
        f"/api/families/{family_id}/members",
        headers=owner_headers,
    )
    assert members_response.status_code == 200
    return str(
        next(item for item in members_response.json() if item["role"] == "member")["id"]
    )


def activate_member_via_api(
    client: TestClient,
    *,
    member_id: str,
    owner_headers: dict[str, str],
    member_headers: dict[str, str],
) -> str:
    access_response = client.post(
        f"/api/families/members/{member_id}/access-provided",
        headers=owner_headers,
    )
    assert access_response.status_code == 200
    confirmation_response = client.post(
        f"/api/families/members/{member_id}/access-confirmed",
        headers=member_headers,
    )
    assert confirmation_response.status_code == 200
    payment_id = str(confirmation_response.json()["payment"]["id"])
    report_response = client.post(
        f"/api/families/payments/{payment_id}/report-paid",
        headers=member_headers,
    )
    assert report_response.status_code == 200
    confirm_response = client.post(
        f"/api/families/payments/{payment_id}/confirm",
        headers=owner_headers,
    )
    assert confirm_response.status_code == 200
    assert confirm_response.json()["member"]["status"] == "active"
    return payment_id


def test_family_api_happy_path_keeps_requisites_private_until_access(
    client: TestClient,
    service: FamilyService,
) -> None:
    owner_headers = auth_headers(610001, "api_owner", "API Owner")
    member_headers = auth_headers(610002, "api_member", "API Member")
    create_response = client.post(
        "/api/families",
        headers=owner_headers,
        json={
            "service_id": str(service.id),
            "period": "monthly",
            "max_members": 4,
            "total_price_kzt": 3990,
            "payment_day": 15,
            "next_payment_date": (date.today() + timedelta(days=30)).isoformat(),
            "description": "API integration family",
            "owner_rules": "Access first, payment after check.",
            "payment_bank": "kaspi",
            "payment_phone": "+77001234567",
        },
    )
    assert create_response.status_code == 201
    family_id = create_response.json()["family"]["id"]

    owner_search = client.get("/api/families", headers=owner_headers)
    member_search = client.get("/api/families", headers=member_headers)
    assert owner_search.status_code == 200
    assert owner_search.json() == []
    assert [item["id"] for item in member_search.json()] == [family_id]

    before_request = client.get(
        f"/api/families/{family_id}/view",
        headers=member_headers,
    )
    assert before_request.status_code == 200
    assert before_request.json()["owner_username"] is None

    request_headers = {
        **member_headers,
        "Idempotency-Key": "family-request-test-key",
    }
    request_response = client.post(
        f"/api/families/{family_id}/requests",
        headers=request_headers,
    )
    assert request_response.status_code == 201
    request_id = request_response.json()["id"]
    assert request_response.json()["owner_username"] is None
    repeated_request = client.post(
        f"/api/families/{family_id}/requests",
        headers=request_headers,
    )
    assert repeated_request.status_code == 201
    assert repeated_request.json()["id"] == request_id

    pending_search = client.get("/api/families", headers=member_headers)
    assert pending_search.json() == []
    after_request = client.get(
        f"/api/families/{family_id}/view",
        headers=member_headers,
    )
    assert after_request.json()["owner_username"] is None

    owner_requests = client.get(
        f"/api/families/{family_id}/requests",
        headers=owner_headers,
    )
    assert owner_requests.status_code == 200
    assert owner_requests.json()[0]["candidate"]["username"] == "api_member"

    approve_response = client.post(
        f"/api/families/requests/{request_id}/approve",
        headers=owner_headers,
    )
    assert approve_response.status_code == 200
    after_approval = client.get(
        f"/api/families/{family_id}/view",
        headers=member_headers,
    )
    assert after_approval.status_code == 200
    assert after_approval.json()["owner_username"] == "api_owner"
    members_response = client.get(
        f"/api/families/{family_id}/members",
        headers=owner_headers,
    )
    member = next(item for item in members_response.json() if item["role"] == "member")
    member_id = member["id"]

    hidden_requisite = client.get(
        f"/api/families/members/{member_id}/payment-requisite",
        headers=member_headers,
    )
    assert hidden_requisite.status_code == 409
    assert hidden_requisite.json()["detail"] == "ACCESS_NOT_CONFIRMED"

    access_headers = {
        **owner_headers,
        "Idempotency-Key": "access-provided-test-key",
    }
    access_response = client.post(
        f"/api/families/members/{member_id}/access-provided",
        headers=access_headers,
    )
    repeated_access = client.post(
        f"/api/families/members/{member_id}/access-provided",
        headers=access_headers,
    )
    assert access_response.status_code == 200
    assert repeated_access.status_code == 200
    assert repeated_access.json()["id"] == access_response.json()["id"]
    confirm_access_headers = {
        **member_headers,
        "Idempotency-Key": "access-confirmed-test-key",
    }
    confirmation_response = client.post(
        f"/api/families/members/{member_id}/access-confirmed",
        headers=confirm_access_headers,
    )
    repeated_confirmation = client.post(
        f"/api/families/members/{member_id}/access-confirmed",
        headers=confirm_access_headers,
    )
    assert confirmation_response.status_code == 200
    assert repeated_confirmation.status_code == 200
    confirmation = confirmation_response.json()
    assert confirmation["payment_requisite"] == {
        "bank": "kaspi",
        "phone": "+77001234567",
        "recipient_name": None,
    }
    payment_id = confirmation["payment"]["id"]
    assert repeated_confirmation.json()["payment"]["id"] == payment_id

    report_headers = {
        **member_headers,
        "Idempotency-Key": "payment-reported-test-key",
    }
    report_response = client.post(
        f"/api/families/payments/{payment_id}/report-paid",
        headers=report_headers,
    )
    repeated_report = client.post(
        f"/api/families/payments/{payment_id}/report-paid",
        headers=report_headers,
    )
    assert report_response.status_code == 200
    assert report_response.json()["status"] == "payment_reported"
    assert repeated_report.status_code == 200
    assert repeated_report.json()["id"] == payment_id
    payment_confirm_headers = {
        **owner_headers,
        "Idempotency-Key": "payment-confirmed-test-key",
    }
    confirm_response = client.post(
        f"/api/families/payments/{payment_id}/confirm",
        headers=payment_confirm_headers,
    )
    repeated_payment_confirmation = client.post(
        f"/api/families/payments/{payment_id}/confirm",
        headers=payment_confirm_headers,
    )
    assert confirm_response.status_code == 200
    assert repeated_payment_confirmation.status_code == 200
    assert confirm_response.json()["payment"]["status"] == "paid"
    assert confirm_response.json()["member"]["status"] == "active"
    assert repeated_payment_confirmation.json()["payment"]["id"] == payment_id

    member_families = client.get("/api/families/me", headers=member_headers)
    assert member_families.status_code == 200
    assert member_families.json()[0]["membership"]["status"] == "active"

    family_payments = client.get(
        f"/api/families/{family_id}/payments?limit_per_member=2",
        headers=owner_headers,
    )
    assert family_payments.status_code == 200
    member_payments = next(
        item for item in family_payments.json() if item["member_id"] == member_id
    )
    assert len(member_payments["payments"]) == 1


def test_non_member_cannot_view_member_payment_data(
    client: TestClient,
    service: FamilyService,
) -> None:
    owner_headers = auth_headers(610050, "private_owner", "Private Owner")
    member_headers = auth_headers(610051, "private_member", "Private Member")
    outsider_headers = auth_headers(610052, "private_outsider", "Outsider")
    create_response = client.post(
        "/api/families",
        headers=owner_headers,
        json={
            "service_id": str(service.id),
            "period": "monthly",
            "max_members": 4,
            "total_price_kzt": 3990,
            "payment_day": 15,
            "next_payment_date": (date.today() + timedelta(days=30)).isoformat(),
            "payment_bank": "kaspi",
            "payment_phone": "+77001234567",
        },
    )
    family_id = create_response.json()["family"]["id"]
    request_response = client.post(
        f"/api/families/{family_id}/requests",
        headers=member_headers,
    )
    approve_response = client.post(
        f"/api/families/requests/{request_response.json()['id']}/approve",
        headers=owner_headers,
    )
    members_response = client.get(
        f"/api/families/{family_id}/members",
        headers=owner_headers,
    )
    member_id = next(
        item for item in members_response.json() if item["role"] == "member"
    )["id"]

    requisite_response = client.get(
        f"/api/families/members/{member_id}/payment-requisite",
        headers=outsider_headers,
    )
    payments_response = client.get(
        f"/api/families/members/{member_id}/payments",
        headers=outsider_headers,
    )
    leave_response = client.post(
        f"/api/families/members/{member_id}/leave",
        headers=outsider_headers,
    )

    assert create_response.status_code == 201
    assert request_response.status_code == 201
    assert approve_response.status_code == 200
    assert requisite_response.status_code == 403
    assert requisite_response.json()["detail"] == "PAYMENT_REQUISITE_FORBIDDEN"
    assert payments_response.status_code == 403
    assert payments_response.json()["detail"] == "FAMILY_PAYMENTS_FORBIDDEN"
    assert leave_response.status_code == 403
    assert leave_response.json()["detail"] == "ONLY_MEMBER_CAN_LEAVE"


def test_payment_actions_are_limited_to_correct_side(
    client: TestClient,
    service: FamilyService,
) -> None:
    owner_headers = auth_headers(610060, "payment_owner", "Payment Owner")
    member_headers = auth_headers(610061, "payment_member", "Payment Member")
    outsider_headers = auth_headers(610062, "payment_outsider", "Outsider")
    create_response = client.post(
        "/api/families",
        headers=owner_headers,
        json={
            "service_id": str(service.id),
            "period": "monthly",
            "max_members": 4,
            "total_price_kzt": 3990,
            "payment_day": 15,
            "next_payment_date": (date.today() + timedelta(days=30)).isoformat(),
            "payment_bank": "kaspi",
            "payment_phone": "+77001234567",
        },
    )
    family_id = create_response.json()["family"]["id"]
    request_response = client.post(
        f"/api/families/{family_id}/requests",
        headers=member_headers,
    )
    client.post(
        f"/api/families/requests/{request_response.json()['id']}/approve",
        headers=owner_headers,
    )
    members_response = client.get(
        f"/api/families/{family_id}/members",
        headers=owner_headers,
    )
    member_id = next(
        item for item in members_response.json() if item["role"] == "member"
    )["id"]
    client.post(
        f"/api/families/members/{member_id}/access-provided",
        headers=owner_headers,
    )
    access_confirmation = client.post(
        f"/api/families/members/{member_id}/access-confirmed",
        headers=member_headers,
    )
    payment_id = access_confirmation.json()["payment"]["id"]

    owner_report = client.post(
        f"/api/families/payments/{payment_id}/report-paid",
        headers=owner_headers,
    )
    outsider_report = client.post(
        f"/api/families/payments/{payment_id}/report-paid",
        headers=outsider_headers,
    )
    member_confirm = client.post(
        f"/api/families/payments/{payment_id}/confirm",
        headers=member_headers,
    )
    outsider_confirm = client.post(
        f"/api/families/payments/{payment_id}/confirm",
        headers=outsider_headers,
    )
    outsider_not_received = client.post(
        f"/api/families/payments/{payment_id}/not-received",
        headers=outsider_headers,
    )
    member_not_received = client.post(
        f"/api/families/payments/{payment_id}/not-received",
        headers=member_headers,
    )
    report_response = client.post(
        f"/api/families/payments/{payment_id}/report-paid",
        headers=member_headers,
    )
    outsider_cancel_report = client.post(
        f"/api/families/payments/{payment_id}/cancel-report",
        headers=outsider_headers,
    )
    owner_cancel_report = client.post(
        f"/api/families/payments/{payment_id}/cancel-report",
        headers=owner_headers,
    )
    owner_not_received = client.post(
        f"/api/families/payments/{payment_id}/not-received",
        headers=owner_headers,
    )
    report_again = client.post(
        f"/api/families/payments/{payment_id}/report-paid",
        headers=member_headers,
    )
    owner_confirm = client.post(
        f"/api/families/payments/{payment_id}/confirm",
        headers=owner_headers,
    )
    member_confirm_after_paid = client.post(
        f"/api/families/payments/{payment_id}/confirm",
        headers=member_headers,
    )
    member_cancel_after_paid = client.post(
        f"/api/families/payments/{payment_id}/cancel-report",
        headers=member_headers,
    )

    assert create_response.status_code == 201
    assert access_confirmation.status_code == 200
    assert owner_report.status_code == 403
    assert owner_report.json()["detail"] == "ONLY_MEMBER_CAN_REPORT_PAYMENT"
    assert outsider_report.status_code == 403
    assert outsider_report.json()["detail"] == "ONLY_MEMBER_CAN_REPORT_PAYMENT"
    assert member_confirm.status_code == 403
    assert member_confirm.json()["detail"] == "ONLY_OWNER_CAN_CONFIRM_PAYMENT"
    assert outsider_confirm.status_code == 403
    assert outsider_confirm.json()["detail"] == "ONLY_OWNER_CAN_CONFIRM_PAYMENT"
    assert outsider_not_received.status_code == 403
    assert outsider_not_received.json()["detail"] == "ONLY_OWNER_CAN_MARK_NOT_RECEIVED"
    assert member_not_received.status_code == 403
    assert member_not_received.json()["detail"] == "ONLY_OWNER_CAN_MARK_NOT_RECEIVED"
    assert report_response.status_code == 200
    assert report_response.json()["status"] == "payment_reported"
    assert outsider_cancel_report.status_code == 403
    assert outsider_cancel_report.json()["detail"] == "ONLY_MEMBER_CAN_CANCEL_REPORT"
    assert owner_cancel_report.status_code == 403
    assert owner_cancel_report.json()["detail"] == "ONLY_MEMBER_CAN_CANCEL_REPORT"
    assert owner_not_received.status_code == 200
    assert owner_not_received.json()["status"] == "due"
    assert report_again.status_code == 200
    assert report_again.json()["status"] == "payment_reported"
    assert owner_confirm.status_code == 200
    assert owner_confirm.json()["payment"]["status"] == "paid"
    assert member_confirm_after_paid.status_code == 403
    assert member_confirm_after_paid.json()["detail"] == (
        "ONLY_OWNER_CAN_CONFIRM_PAYMENT"
    )
    assert member_cancel_after_paid.status_code == 409
    assert member_cancel_after_paid.json()["detail"] == "PAYMENT_REPORT_NOT_ACTIVE"
