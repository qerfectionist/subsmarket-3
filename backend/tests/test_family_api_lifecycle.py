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
from subsmarket.core.config import settings
from subsmarket.core.database import Base, get_auth_db, get_db
from subsmarket.families.models import Family
from subsmarket.jobs.service import close_due_families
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


def test_member_leave_and_removal_flow_permissions(
    client: TestClient,
    service: FamilyService,
) -> None:
    owner_headers = auth_headers(610070, "removal_owner", "Removal Owner")
    member_headers = auth_headers(610071, "removal_member", "Removal Member")
    outsider_headers = auth_headers(610072, "removal_outsider", "Outsider")
    family_id = create_family_via_api(client, service, owner_headers)
    member_id = approve_member_via_api(
        client,
        family_id=family_id,
        owner_headers=owner_headers,
        member_headers=member_headers,
    )
    activate_member_via_api(
        client,
        member_id=member_id,
        owner_headers=owner_headers,
        member_headers=member_headers,
    )
    owner_members = client.get(
        f"/api/families/{family_id}/members",
        headers=owner_headers,
    ).json()
    owner_member_id = next(item for item in owner_members if item["role"] == "owner")[
        "id"
    ]

    owner_leave = client.post(
        f"/api/families/members/{owner_member_id}/leave",
        headers=owner_headers,
    )
    outsider_remove = client.post(
        f"/api/families/members/{member_id}/remove",
        headers=outsider_headers,
        json={"reason": "other"},
    )
    member_remove = client.post(
        f"/api/families/members/{member_id}/remove",
        headers=member_headers,
        json={"reason": "other"},
    )
    owner_remove = client.post(
        f"/api/families/members/{member_id}/remove",
        headers=owner_headers,
        json={"reason": "no_response"},
    )
    repeated_remove = client.post(
        f"/api/families/members/{member_id}/remove",
        headers=owner_headers,
        json={"reason": "no_response"},
    )
    member_leave = client.post(
        f"/api/families/members/{member_id}/leave",
        headers=member_headers,
    )
    member_leave_again = client.post(
        f"/api/families/members/{member_id}/leave",
        headers=member_headers,
    )
    removed_member_requisite = client.get(
        f"/api/families/members/{member_id}/payment-requisite",
        headers=member_headers,
    )
    removed_member_audit = client.get(
        f"/api/families/{family_id}/audit-log",
        headers=member_headers,
    )
    owner_audit = client.get(
        f"/api/families/{family_id}/audit-log",
        headers=owner_headers,
    )
    family_after_removal = client.get(
        f"/api/families/{family_id}",
        headers=owner_headers,
    )

    assert owner_leave.status_code == 400
    assert owner_leave.json()["detail"] == "OWNER_MUST_CLOSE_FAMILY"
    assert outsider_remove.status_code == 403
    assert outsider_remove.json()["detail"] == "ONLY_OWNER_CAN_REMOVE_MEMBER"
    assert member_remove.status_code == 403
    assert member_remove.json()["detail"] == "ONLY_OWNER_CAN_REMOVE_MEMBER"
    assert owner_remove.status_code == 200
    assert owner_remove.json()["status"] == "removed"
    assert owner_remove.json()["removal_reason"] == "no_response"
    assert owner_remove.json()["removed_at"] is not None
    assert repeated_remove.status_code == 409
    assert repeated_remove.json()["detail"] == "MEMBER_NOT_REMOVABLE"
    assert member_leave.status_code == 409
    assert member_leave.json()["detail"] == "MEMBER_NOT_ACTIVE"
    assert member_leave_again.status_code == 409
    assert member_leave_again.json()["detail"] == "MEMBER_NOT_ACTIVE"
    assert removed_member_requisite.status_code == 403
    assert removed_member_requisite.json()["detail"] == "PAYMENT_REQUISITE_FORBIDDEN"
    assert removed_member_audit.status_code == 403
    assert removed_member_audit.json()["detail"] == "FAMILY_AUDIT_FORBIDDEN"
    assert owner_audit.status_code == 200
    assert any(
        item["action"] == "family_member_removed_by_owner"
        for item in owner_audit.json()
    )
    assert family_after_removal.status_code == 200
    assert family_after_removal.json()["active_members_count"] == 1


def test_full_closing_and_closed_family_api_rules(
    client: TestClient,
    db: Session,
    service: FamilyService,
) -> None:
    full_owner_headers = auth_headers(610080, "full_owner", "Full Owner")
    full_member_headers = auth_headers(610081, "full_member", "Full Member")
    full_candidate_headers = auth_headers(
        610082,
        "full_candidate",
        "Full Candidate",
    )
    full_family_id = create_family_via_api(
        client,
        service,
        full_owner_headers,
        max_members=2,
    )
    approve_member_via_api(
        client,
        family_id=full_family_id,
        owner_headers=full_owner_headers,
        member_headers=full_member_headers,
    )

    full_request = client.post(
        f"/api/families/{full_family_id}/requests",
        headers=full_candidate_headers,
    )
    full_invite = client.post(
        f"/api/families/{full_family_id}/invite",
        headers=full_owner_headers,
    )

    assert full_request.status_code == 409
    assert full_request.json()["detail"] == "FAMILY_NOT_JOINABLE"
    assert full_invite.status_code == 201
    full_invite_lookup = client.get(
        f"/api/families/invites/{full_invite.json()['code']}",
        headers=full_candidate_headers,
    )
    assert full_invite_lookup.status_code == 200
    assert full_invite_lookup.json()["family"]["status"] == "full"
    assert full_invite_lookup.json()["family"]["free_slots"] == 0
    assert full_invite_lookup.json()["can_request"] is False

    closing_owner_headers = auth_headers(610083, "closing_owner", "Closing Owner")
    closing_member_headers = auth_headers(
        610084,
        "closing_member",
        "Closing Member",
    )
    pending_candidate_headers = auth_headers(
        610085,
        "closing_candidate",
        "Closing Candidate",
    )
    new_candidate_headers = auth_headers(
        610086,
        "new_closing_candidate",
        "New Closing Candidate",
    )
    closing_family_id = create_family_via_api(client, service, closing_owner_headers)
    closing_member_id = approve_member_via_api(
        client,
        family_id=closing_family_id,
        owner_headers=closing_owner_headers,
        member_headers=closing_member_headers,
    )
    request_response = client.post(
        f"/api/families/{closing_family_id}/requests",
        headers=pending_candidate_headers,
    )
    invite_code = client.post(
        f"/api/families/{closing_family_id}/invite",
        headers=closing_owner_headers,
    ).json()["code"]
    close_response = client.post(
        f"/api/families/{closing_family_id}/close",
        headers=closing_owner_headers,
        json={"closes_on": (date.today() + timedelta(days=14)).isoformat()},
    )
    repeated_close = client.post(
        f"/api/families/{closing_family_id}/close",
        headers=closing_owner_headers,
        json={"closes_on": (date.today() + timedelta(days=14)).isoformat()},
    )
    pending_candidate_requests = client.get(
        "/api/families/requests/me",
        headers=pending_candidate_headers,
    )
    closing_request = client.post(
        f"/api/families/{closing_family_id}/requests",
        headers=new_candidate_headers,
    )
    closing_invite_lookup = client.get(
        f"/api/families/invites/{invite_code}",
        headers=new_candidate_headers,
    )
    closing_ack = client.post(
        f"/api/families/{closing_family_id}/acknowledge-closing",
        headers=closing_member_headers,
    )
    access_after_closing = client.post(
        f"/api/families/members/{closing_member_id}/access-provided",
        headers=closing_owner_headers,
    )

    assert request_response.status_code == 201
    assert close_response.status_code == 200
    assert close_response.json()["status"] == "closing"
    assert close_response.json()["is_search_visible"] is False
    assert repeated_close.status_code == 200
    assert repeated_close.json()["id"] == closing_family_id
    assert pending_candidate_requests.status_code == 200
    assert pending_candidate_requests.json()[0]["status"] == "cancelled"
    assert pending_candidate_requests.json()[0]["cancel_reason"] == "family_closing"
    assert closing_request.status_code == 409
    assert closing_request.json()["detail"] == "FAMILY_NOT_JOINABLE"
    assert closing_invite_lookup.status_code == 410
    assert closing_invite_lookup.json()["detail"] == "FAMILY_INVITE_INACTIVE"
    assert closing_ack.status_code == 200
    assert closing_ack.json()["closing_acknowledged_at"] is not None
    assert access_after_closing.status_code == 409
    assert access_after_closing.json()["detail"] == "FAMILY_NOT_MUTABLE"

    family = db.get(Family, UUID(closing_family_id))
    assert family is not None
    family.closes_at = family.closing_started_at - timedelta(seconds=1)
    db.commit()
    closed_count, _ = close_due_families(db)
    close_closed_again = client.post(
        f"/api/families/{closing_family_id}/close",
        headers=closing_owner_headers,
        json={"closes_on": (date.today() + timedelta(days=14)).isoformat()},
    )
    closed_request = client.post(
        f"/api/families/{closing_family_id}/requests",
        headers=auth_headers(610087, "closed_candidate", "Closed Candidate"),
    )

    assert closed_count == 1
    assert close_closed_again.status_code == 409
    assert close_closed_again.json()["detail"] == "FAMILY_ALREADY_CLOSED"
    assert closed_request.status_code == 409
    assert closed_request.json()["detail"] == "FAMILY_NOT_JOINABLE"


def test_family_by_id_requires_telegram_auth_in_production(
    client: TestClient,
    service: FamilyService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    owner_headers = auth_headers(610101, "api_owner_secure", "API Owner")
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
            "description": "Private by id",
            "owner_rules": "Access first.",
            "payment_bank": "kaspi",
            "payment_phone": "+77001234567",
        },
    )
    assert create_response.status_code == 201
    family_id = create_response.json()["family"]["id"]

    monkeypatch.setattr(settings, "app_env", "production")

    response = client.get(f"/api/families/{family_id}")

    assert response.status_code == 401
    assert response.json()["detail"] == "TELEGRAM_INIT_DATA_REQUIRED"


def test_hidden_family_opens_only_with_current_invite_code(
    client: TestClient,
    service: FamilyService,
) -> None:
    owner = auth_headers(950001, "hidden_owner", "Owner")
    stranger = auth_headers(950002, "hidden_stranger", "Stranger")
    invitee = auth_headers(950003, "hidden_invitee", "Invitee")
    old_link_holder = auth_headers(950004, "hidden_old_link", "Old")
    family_id = create_family_via_api(client, service, owner)
    first_code = client.post(f"/api/families/{family_id}/invite", headers=owner).json()[
        "code"
    ]
    hidden = client.patch(
        f"/api/families/{family_id}/visibility",
        headers=owner,
        json={"is_search_visible": False},
    )
    assert hidden.status_code == 200

    # Knowing the id without the code reveals nothing and allows nothing.
    for path in (f"/api/families/{family_id}", f"/api/families/{family_id}/view"):
        response = client.get(path, headers=stranger)
        assert response.status_code == 404
        assert response.json()["detail"] == "FAMILY_NOT_FOUND"
    no_code = client.post(f"/api/families/{family_id}/requests", headers=stranger)
    assert no_code.status_code == 409
    assert no_code.json()["detail"] == "FAMILY_NOT_JOINABLE"

    # The old link holder opened the family while the first code was active.
    resolved = client.get(
        f"/api/families/invites/{first_code}", headers=old_link_holder
    )
    assert resolved.status_code == 200
    assert resolved.json()["can_request"] is True

    rotated = client.post(f"/api/families/{family_id}/invite/rotate", headers=owner)
    assert rotated.status_code == 200
    second_code = rotated.json()["code"]

    stale = client.post(
        f"/api/families/{family_id}/requests",
        headers=old_link_holder,
        params={"invite_code": first_code},
    )
    assert stale.status_code == 409
    assert stale.json()["detail"] == "FAMILY_NOT_JOINABLE"
    stale_view = client.get(
        f"/api/families/{family_id}/view",
        headers=old_link_holder,
        params={"invite_code": first_code},
    )
    assert stale_view.status_code == 404

    view = client.get(
        f"/api/families/{family_id}/view",
        headers=invitee,
        params={"invite_code": second_code},
    )
    assert view.status_code == 200
    assert view.json()["can_request"] is True
    joined = client.post(
        f"/api/families/{family_id}/requests",
        headers=invitee,
        params={"invite_code": second_code},
    )
    assert joined.status_code == 201

    # Once linked by a request, the candidate keeps seeing the family.
    linked_view = client.get(f"/api/families/{family_id}/view", headers=invitee)
    assert linked_view.status_code == 200
    assert linked_view.json()["my_request"]["status"] == "pending"
    assert client.get(f"/api/families/{family_id}", headers=owner).status_code == 200

    malformed = client.get(
        f"/api/families/{family_id}/view",
        headers=stranger,
        params={"invite_code": "abc"},
    )
    assert malformed.status_code == 400
    assert malformed.json()["detail"] == "INVALID_FAMILY_INVITE_CODE"
