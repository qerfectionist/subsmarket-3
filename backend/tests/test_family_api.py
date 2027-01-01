from __future__ import annotations

from collections.abc import Iterator
from datetime import date, timedelta
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from subsmarket.catalog.models import FamilyService
from subsmarket.core.database import Base, get_auth_db, get_db
from subsmarket.families.models import Family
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


def test_family_creation_is_idempotent(
    client: TestClient,
    service: FamilyService,
) -> None:
    headers = {
        **auth_headers(610000, "idempotent_owner", "Idempotent Owner"),
        "Idempotency-Key": "family-create-test-key",
    }
    payload = {
        "service_id": str(service.id),
        "period": "monthly",
        "max_members": 4,
        "total_price_kzt": 4000,
        "payment_day": 15,
        "next_payment_date": (date.today() + timedelta(days=30)).isoformat(),
        "payment_bank": "kaspi",
        "payment_phone": "+77001234567",
    }

    first = client.post("/api/families", headers=headers, json=payload)
    repeated = client.post("/api/families", headers=headers, json=payload)
    changed = client.post(
        "/api/families",
        headers=headers,
        json={**payload, "total_price_kzt": 4500},
    )

    assert first.status_code == 201
    assert repeated.status_code == 201
    assert repeated.json()["family"]["id"] == first.json()["family"]["id"]
    assert changed.status_code == 409
    assert changed.json()["detail"] == "IDEMPOTENCY_KEY_REUSED"


def test_owner_can_confirm_family_availability_via_api(
    client: TestClient,
    service: FamilyService,
) -> None:
    owner_headers = auth_headers(610002, "availability_owner", "Availability Owner")
    member_headers = auth_headers(610003, "availability_member", "Availability Member")
    family_id = create_family_via_api(client, service, owner_headers)

    owner_response = client.post(
        f"/api/families/{family_id}/confirm-availability",
        headers=owner_headers,
    )
    member_response = client.post(
        f"/api/families/{family_id}/confirm-availability",
        headers=member_headers,
    )

    assert owner_response.status_code == 200
    assert owner_response.json()["availability_confirmed_at"] is not None
    assert owner_response.json()["availability_expires_at"] is not None
    assert member_response.status_code == 403
    assert member_response.json()["detail"] == "ONLY_OWNER_CAN_CHANGE_FAMILY"


def test_family_search_page_uses_cursor_without_duplicates(
    client: TestClient,
    service: FamilyService,
) -> None:
    candidate_headers = auth_headers(610006, "cursor_candidate", "Candidate")
    payload = {
        "service_id": str(service.id),
        "period": "monthly",
        "max_members": 4,
        "total_price_kzt": 4000,
        "payment_day": 15,
        "next_payment_date": (date.today() + timedelta(days=30)).isoformat(),
        "payment_bank": "kaspi",
        "payment_phone": "+77001234567",
    }
    for index in range(3):
        response = client.post(
            "/api/families",
            headers=auth_headers(
                610020 + index,
                f"cursor_owner_{index}",
                f"Owner {index}",
            ),
            json={**payload, "payment_phone": f"+7700{610020 + index:07d}"},
        )
        assert response.status_code == 201

    first_page = client.get(
        "/api/families/page?limit=2",
        headers=candidate_headers,
    )
    assert first_page.status_code == 200
    first_body = first_page.json()
    first_ids = {item["id"] for item in first_body["items"]}
    assert len(first_ids) == 2
    assert first_body["next_cursor"]

    second_page = client.get(
        f"/api/families/page?limit=2&cursor={first_body['next_cursor']}",
        headers=candidate_headers,
    )
    assert second_page.status_code == 200
    second_body = second_page.json()
    second_ids = {item["id"] for item in second_body["items"]}
    assert len(second_ids) == 1
    assert first_ids.isdisjoint(second_ids)
    assert second_body["next_cursor"] is None

    invalid_cursor = client.get(
        "/api/families/page?cursor=bad-cursor",
        headers=candidate_headers,
    )
    assert invalid_cursor.status_code == 400
    assert invalid_cursor.json()["detail"] == "INVALID_PAGE_CURSOR"


def test_family_search_page_cursor_handles_unconfirmed_availability(
    client: TestClient,
    db: Session,
    service: FamilyService,
) -> None:
    candidate_headers = auth_headers(610106, "cursor_null_candidate", "Candidate")
    family_ids: list[str] = []
    for index in range(3):
        family_id = create_family_via_api(
            client,
            service,
            auth_headers(
                610120 + index,
                f"cursor_null_owner_{index}",
                f"Owner {index}",
            ),
        )
        family = db.get(Family, UUID(family_id))
        assert family is not None
        family.availability_confirmed_at = None
        family.availability_expires_at = None
        family_ids.append(family_id)
    db.commit()

    first_page = client.get(
        "/api/families/page?limit=2",
        headers=candidate_headers,
    )
    assert first_page.status_code == 200
    first_body = first_page.json()
    first_ids = {item["id"] for item in first_body["items"]}
    assert len(first_ids) == 2
    assert first_body["next_cursor"]

    second_page = client.get(
        f"/api/families/page?limit=2&cursor={first_body['next_cursor']}",
        headers=candidate_headers,
    )
    assert second_page.status_code == 200
    second_body = second_page.json()
    second_ids = {item["id"] for item in second_body["items"]}
    assert len(second_ids) == 1
    assert first_ids.isdisjoint(second_ids)
    assert first_ids | second_ids == set(family_ids)
    assert second_body["next_cursor"] is None


def test_family_search_keeps_subscriptions_and_tariffs_separate(
    client: TestClient,
    db: Session,
    service: FamilyService,
) -> None:
    tariff_service = FamilyService(
        slug="api-tariff-service",
        name="API Tariff Service",
        variant="Family Tariff",
        family_type="tariff",
        category="mobile_tariffs",
        subcategory=None,
        max_members=5,
        supported_periods=["monthly"],
        status="active",
        service_metadata={},
    )
    db.add(tariff_service)
    db.commit()
    db.refresh(tariff_service)

    subscription_response = client.post(
        "/api/families",
        headers=auth_headers(610030, "subscription_owner", "Subscription Owner"),
        json={
            "service_id": str(service.id),
            "period": "monthly",
            "max_members": 4,
            "total_price_kzt": 4000,
            "payment_day": 15,
            "next_payment_date": (date.today() + timedelta(days=30)).isoformat(),
            "payment_bank": "kaspi",
            "payment_phone": "+77001234567",
        },
    )
    tariff_response = client.post(
        "/api/families",
        headers=auth_headers(610031, "tariff_owner", "Tariff Owner"),
        json={
            "service_id": str(tariff_service.id),
            "plan_name": "  Premium   Family 4  ",
            "period": "monthly",
            "max_members": 4,
            "total_price_kzt": 6000,
            "payment_day": 15,
            "next_payment_date": (date.today() + timedelta(days=30)).isoformat(),
            "payment_bank": "kaspi",
            "payment_phone": "+77001234567",
        },
    )
    candidate_headers = auth_headers(610032, "type_candidate", "Type Candidate")

    subscriptions = client.get(
        "/api/families?family_type=subscription",
        headers=candidate_headers,
    )
    tariffs = client.get(
        "/api/families?family_type=tariff",
        headers=candidate_headers,
    )

    assert subscription_response.status_code == 201
    assert tariff_response.status_code == 201
    assert [item["id"] for item in subscriptions.json()] == [
        subscription_response.json()["family"]["id"]
    ]
    assert [item["id"] for item in tariffs.json()] == [
        tariff_response.json()["family"]["id"]
    ]
    assert subscriptions.json()[0]["family_type"] == "subscription"
    assert tariffs.json()[0]["family_type"] == "tariff"
    assert tariffs.json()[0]["plan_name"] == "Premium Family 4"


def test_family_create_validates_tariff_plan_name(
    client: TestClient,
    db: Session,
    service: FamilyService,
) -> None:
    tariff_service = FamilyService(
        slug="api-tariff-plan-validation",
        name="Plan Operator",
        variant="Family Tariff",
        family_type="tariff",
        category="mobile_tariffs",
        subcategory=None,
        max_members=5,
        supported_periods=["monthly"],
        status="active",
        service_metadata={},
    )
    db.add(tariff_service)
    db.commit()
    db.refresh(tariff_service)

    missing_plan = client.post(
        "/api/families",
        headers=auth_headers(610033, "tariff_missing_plan", "Tariff Owner"),
        json=family_payload(tariff_service),
    )
    subscription_with_plan = client.post(
        "/api/families",
        headers=auth_headers(610034, "subscription_with_plan", "Subscription Owner"),
        json={**family_payload(service), "plan_name": "Not a subscription field"},
    )

    assert missing_plan.status_code == 400
    assert missing_plan.json()["detail"] == "TARIFF_PLAN_NAME_REQUIRED"
    assert subscription_with_plan.status_code == 400
    assert subscription_with_plan.json()["detail"] == "PLAN_NAME_ONLY_FOR_TARIFF"


def test_family_invite_lifecycle_and_hidden_discovery(
    client: TestClient,
    service: FamilyService,
) -> None:
    owner_headers = auth_headers(610010, "invite_owner", "Invite Owner")
    candidate_headers = auth_headers(610011, "invite_candidate", "Candidate")
    create_response = client.post(
        "/api/families",
        headers=owner_headers,
        json={
            "service_id": str(service.id),
            "period": "monthly",
            "max_members": 4,
            "total_price_kzt": 4000,
            "payment_day": 15,
            "next_payment_date": (date.today() + timedelta(days=30)).isoformat(),
            "payment_bank": "kaspi",
            "payment_phone": "+77001234567",
        },
    )
    assert create_response.status_code == 201
    family_id = create_response.json()["family"]["id"]
    created_invite = create_response.json().get("invite")
    assert created_invite is not None
    assert len(created_invite["code"]) == 6
    assert created_invite["code"].isdigit()

    invite_response = client.post(
        f"/api/families/{family_id}/invite",
        headers=owner_headers,
    )
    assert invite_response.status_code == 201
    first_code = invite_response.json()["code"]
    assert first_code == created_invite["code"]
    assert len(first_code) == 6
    assert first_code.isdigit()

    hidden = client.patch(
        f"/api/families/{family_id}/visibility",
        headers=owner_headers,
        json={"is_search_visible": False},
    )
    assert hidden.status_code == 200
    assert hidden.json()["is_search_visible"] is False
    assert client.get("/api/families", headers=candidate_headers).json() == []

    resolved = client.get(
        f"/api/families/invites/{first_code}",
        headers=candidate_headers,
    )
    assert resolved.status_code == 200
    assert resolved.json()["family"]["id"] == family_id
    assert resolved.json()["can_request"] is True

    rotated = client.post(
        f"/api/families/{family_id}/invite/rotate",
        headers=owner_headers,
    )
    assert rotated.status_code == 200
    second_code = rotated.json()["code"]
    assert second_code != first_code
    assert (
        client.get(
            f"/api/families/invites/{first_code}",
            headers=candidate_headers,
        ).status_code
        == 410
    )

    disabled = client.post(
        f"/api/families/{family_id}/invite/disable",
        headers=owner_headers,
    )
    assert disabled.status_code == 204
    assert (
        client.get(
            f"/api/families/invites/{second_code}",
            headers=candidate_headers,
        ).status_code
        == 410
    )

    active_again = client.post(
        f"/api/families/{family_id}/invite",
        headers=owner_headers,
    ).json()["code"]
    past_close_response = client.post(
        f"/api/families/{family_id}/close",
        headers=owner_headers,
        json={"closes_on": (date.today() - timedelta(days=1)).isoformat()},
    )
    closes_on = date.today() + timedelta(days=30)
    close_response = client.post(
        f"/api/families/{family_id}/close",
        headers=owner_headers,
        json={"closes_on": closes_on.isoformat()},
    )
    assert past_close_response.status_code == 422
    past_errors = past_close_response.json()["detail"]
    assert any("CLOSES_ON_IN_PAST" in str(e) for e in past_errors)
    assert close_response.status_code == 200
    assert close_response.json()["is_search_visible"] is False
    assert close_response.json()["closes_at"].startswith(closes_on.isoformat())
    closed_invite = client.get(
        f"/api/families/invites/{active_again}",
        headers=candidate_headers,
    )
    assert closed_invite.status_code == 410
    assert closed_invite.json()["detail"] == "FAMILY_INVITE_INACTIVE"


def test_non_owner_cannot_manage_family_or_requests(
    client: TestClient,
    service: FamilyService,
) -> None:
    owner_headers = auth_headers(610040, "permission_owner", "Permission Owner")
    candidate_headers = auth_headers(
        610041,
        "permission_candidate",
        "Permission Candidate",
    )
    outsider_headers = auth_headers(610042, "permission_outsider", "Outsider")
    create_response = client.post(
        "/api/families",
        headers=owner_headers,
        json={
            "service_id": str(service.id),
            "period": "monthly",
            "max_members": 4,
            "total_price_kzt": 4000,
            "payment_day": 15,
            "next_payment_date": (date.today() + timedelta(days=30)).isoformat(),
            "payment_bank": "kaspi",
            "payment_phone": "+77001234567",
        },
    )
    family_id = create_response.json()["family"]["id"]
    request_response = client.post(
        f"/api/families/{family_id}/requests",
        headers=candidate_headers,
    )
    request_id = request_response.json()["id"]

    checks = [
        client.get(f"/api/families/{family_id}/requests", headers=outsider_headers),
        client.get(f"/api/families/{family_id}/members", headers=outsider_headers),
        client.get(f"/api/families/{family_id}/payments", headers=outsider_headers),
        client.get(f"/api/families/{family_id}/invite", headers=outsider_headers),
        client.post(
            f"/api/families/requests/{request_id}/approve",
            headers=outsider_headers,
        ),
        client.post(
            f"/api/families/requests/{request_id}/reject",
            headers=outsider_headers,
        ),
        client.post(
            f"/api/families/{family_id}/close",
            headers=outsider_headers,
            json={"closes_on": (date.today() + timedelta(days=30)).isoformat()},
        ),
    ]

    assert create_response.status_code == 201
    assert request_response.status_code == 201
    assert [response.status_code for response in checks] == [403] * len(checks)
    assert checks[0].json()["detail"] == "ONLY_OWNER_CAN_VIEW_REQUESTS"
    assert checks[1].json()["detail"] == "ONLY_OWNER_CAN_VIEW_MEMBERS"
    assert checks[2].json()["detail"] == "ONLY_OWNER_CAN_VIEW_PAYMENTS"
    assert checks[3].json()["detail"] == "ONLY_OWNER_CAN_VIEW_INVITE"
    assert checks[4].json()["detail"] == "ONLY_OWNER_CAN_APPROVE_REQUEST"
    assert checks[5].json()["detail"] == "ONLY_OWNER_CAN_REJECT_REQUEST"
    assert checks[6].json()["detail"] == "ONLY_OWNER_CAN_CHANGE_FAMILY"


def test_wrong_roles_cannot_mutate_family_request_or_access(
    client: TestClient,
    service: FamilyService,
) -> None:
    owner_headers = auth_headers(610043, "role_owner", "Role Owner")
    member_headers = auth_headers(610044, "role_member", "Role Member")
    outsider_headers = auth_headers(610045, "role_outsider", "Role Outsider")
    family_id = create_family_via_api(client, service, owner_headers)
    request_response = client.post(
        f"/api/families/{family_id}/requests",
        headers=member_headers,
    )
    request_id = request_response.json()["id"]

    non_owner_mutations = [
        client.patch(
            f"/api/families/{family_id}/description",
            headers=outsider_headers,
            json={"description": "bad edit"},
        ),
        client.patch(
            f"/api/families/{family_id}/price",
            headers=outsider_headers,
            json={"total_price_kzt": 4500},
        ),
        client.patch(
            f"/api/families/{family_id}/payment-day",
            headers=outsider_headers,
            json={
                "payment_day": 20,
                "next_payment_date": (date.today() + timedelta(days=40)).isoformat(),
            },
        ),
        client.patch(
            f"/api/families/{family_id}/visibility",
            headers=outsider_headers,
            json={"is_search_visible": False},
        ),
        client.post(
            f"/api/families/{family_id}/confirm-availability",
            headers=outsider_headers,
        ),
        client.post(
            f"/api/families/{family_id}/invite/rotate",
            headers=outsider_headers,
        ),
        client.post(
            f"/api/families/{family_id}/invite/disable",
            headers=outsider_headers,
        ),
    ]
    outsider_cancel_request = client.post(
        f"/api/families/requests/{request_id}/cancel",
        headers=outsider_headers,
    )
    approval_response = client.post(
        f"/api/families/requests/{request_id}/approve",
        headers=owner_headers,
    )
    members_response = client.get(
        f"/api/families/{family_id}/members",
        headers=owner_headers,
    )
    member_id = next(
        item for item in members_response.json() if item["role"] == "member"
    )["id"]

    outsider_access = client.post(
        f"/api/families/members/{member_id}/access-provided",
        headers=outsider_headers,
    )
    member_access = client.post(
        f"/api/families/members/{member_id}/access-provided",
        headers=member_headers,
    )
    owner_access = client.post(
        f"/api/families/members/{member_id}/access-provided",
        headers=owner_headers,
    )
    access_confirmation = client.post(
        f"/api/families/members/{member_id}/access-confirmed",
        headers=member_headers,
    )
    payment_id = access_confirmation.json()["payment"]["id"]
    client.post(
        f"/api/families/payments/{payment_id}/report-paid",
        headers=member_headers,
    )
    client.post(
        f"/api/families/payments/{payment_id}/confirm",
        headers=owner_headers,
    )

    assert request_response.status_code == 201
    assert [response.status_code for response in non_owner_mutations] == [403] * len(
        non_owner_mutations
    )
    assert outsider_cancel_request.status_code == 404
    assert outsider_cancel_request.json()["detail"] == "FAMILY_REQUEST_NOT_FOUND"
    assert approval_response.status_code == 200
    assert outsider_access.status_code == 403
    assert outsider_access.json()["detail"] == "ONLY_OWNER_CAN_PROVIDE_ACCESS"
    assert member_access.status_code == 403
    assert member_access.json()["detail"] == "ONLY_OWNER_CAN_PROVIDE_ACCESS"
    assert owner_access.status_code == 200
    assert access_confirmation.status_code == 200


def test_both_sides_can_cancel_membership_before_access(
    client: TestClient,
    service: FamilyService,
) -> None:
    owner_headers = auth_headers(610046, "cancel_owner", "Cancel Owner")
    first_member_headers = auth_headers(610047, "cancel_member_one", "Member One")
    second_member_headers = auth_headers(610048, "cancel_member_two", "Member Two")
    outsider_headers = auth_headers(610049, "cancel_outsider", "Outsider")
    family_id = create_family_via_api(
        client,
        service,
        owner_headers,
        max_members=3,
    )
    for member_headers in (first_member_headers, second_member_headers):
        request_response = client.post(
            f"/api/families/{family_id}/requests",
            headers=member_headers,
        )
        assert request_response.status_code == 201
        approval_response = client.post(
            f"/api/families/requests/{request_response.json()['id']}/approve",
            headers=owner_headers,
        )
        assert approval_response.status_code == 200
    members = client.get(
        f"/api/families/{family_id}/members",
        headers=owner_headers,
    ).json()
    first_member_id = next(
        item["id"]
        for item in members
        if item["user"]["username"] == "cancel_member_one"
    )
    second_member_id = next(
        item["id"]
        for item in members
        if item["user"]["username"] == "cancel_member_two"
    )

    outsider_cancel = client.post(
        f"/api/families/members/{first_member_id}/cancel-before-access",
        headers=outsider_headers,
    )
    candidate_cancel = client.post(
        f"/api/families/members/{first_member_id}/cancel-before-access",
        headers=first_member_headers,
    )
    owner_cancel = client.post(
        f"/api/families/members/{second_member_id}/cancel-before-access",
        headers=owner_headers,
    )
    family_after_cancels = client.get(
        f"/api/families/{family_id}",
        headers=owner_headers,
    )
    repeat_request = client.post(
        f"/api/families/{family_id}/requests",
        headers=first_member_headers,
    )

    assert outsider_cancel.status_code == 403
    assert outsider_cancel.json()["detail"] == "MEMBER_CANCEL_FORBIDDEN"
    assert candidate_cancel.status_code == 200
    assert candidate_cancel.json()["status"] == "cancelled_before_access"
    assert owner_cancel.status_code == 200
    assert owner_cancel.json()["status"] == "cancelled_before_access"
    assert family_after_cancels.status_code == 200
    assert family_after_cancels.json()["status"] == "active"
    assert family_after_cancels.json()["active_members_count"] == 1
    assert repeat_request.status_code == 201
    assert repeat_request.json()["status"] == "pending"
