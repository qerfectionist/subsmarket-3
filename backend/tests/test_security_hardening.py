from __future__ import annotations

import asyncio
from datetime import date, timedelta
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
from starlette.requests import Request

from subsmarket.core.rate_limit import (
    DEFAULT_RATE_LIMIT_RULES,
    InMemoryRateLimiter,
    reset_rate_limiter,
)
from subsmarket.core.security_headers import (
    RequestSizeLimitMiddleware,
    SecurityHeadersMiddleware,
)
from subsmarket.families.schemas import (
    FamilyChatKindUpdate,
    FamilyChatWhatsappUpdate,
    FamilyCloseCreate,
    FamilyCreate,
    FamilyDescriptionUpdate,
    FamilyRequestCreate,
)
from subsmarket.main import create_app
from subsmarket.marketplace.account_schemas import AccountRequestAction
from subsmarket.marketplace.schemas import MarketplaceRequestCreate

EXPECTED_SECURITY_HEADERS = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "x-robots-tag": "noindex, nofollow, noarchive",
}


def _dummy_request(method: str, path: str) -> Request:
    scope = {
        "type": "http",
        "method": method,
        "path": path,
        "headers": [],
    }
    return Request(scope)


def test_security_headers_present_on_normal_and_error_responses() -> None:
    reset_rate_limiter()
    app = create_app()
    with TestClient(app) as client:
        ok_resp = client.get("/health")
        assert ok_resp.status_code == 200
        for header, expected in EXPECTED_SECURITY_HEADERS.items():
            assert ok_resp.headers.get(header) == expected

        webhook_limit = RequestSizeLimitMiddleware.WEBHOOK_MAX_BODY_BYTES
        too_large_resp = client.post(
            "/api/telegram/webhook",
            headers={"content-length": str(webhook_limit + 1)},
            content=b"{}",
        )
        assert too_large_resp.status_code == 413
        assert too_large_resp.json() == {"detail": "REQUEST_TOO_LARGE"}
        for header, expected in EXPECTED_SECURITY_HEADERS.items():
            assert too_large_resp.headers.get(header) == expected


def test_request_size_limit_handles_invalid_and_oversized_content_length() -> None:
    inner = FastAPI()

    @inner.post("/echo")
    async def echo(request: Request) -> dict[str, int]:
        body = await request.body()
        return {"size": len(body)}

    inner.add_middleware(RequestSizeLimitMiddleware)
    inner.add_middleware(SecurityHeadersMiddleware)

    with TestClient(inner) as client:
        bad = client.post(
            "/echo", headers={"content-length": "not-a-number"}, content=b"{}"
        )
        assert bad.status_code == 400
        assert bad.json() == {"detail": "INVALID_CONTENT_LENGTH"}

        negative = client.post("/echo", headers={"content-length": "-5"}, content=b"{}")
        assert negative.status_code == 400
        assert negative.json() == {"detail": "INVALID_CONTENT_LENGTH"}

        max_limit = RequestSizeLimitMiddleware.MAX_BODY_BYTES
        oversized = client.post(
            "/echo",
            headers={"content-length": str(max_limit + 1)},
            content=b"{}",
        )
        assert oversized.status_code == 413
        assert oversized.json() == {"detail": "REQUEST_TOO_LARGE"}

        ok = client.post("/echo", content=b'{"ok":true}')
        assert ok.status_code == 200
        assert ok.json() == {"size": 11}


def test_request_size_limit_allows_payment_proofs_up_to_8mb() -> None:
    inner = FastAPI()

    @inner.post("/api/families/payment-proofs")
    async def upload_proof(request: Request) -> dict[str, int]:
        body = await request.body()
        return {"size": len(body)}

    inner.add_middleware(RequestSizeLimitMiddleware)
    inner.add_middleware(SecurityHeadersMiddleware)

    with TestClient(inner) as client:
        two_mb = b"x" * (2 * 1024 * 1024)
        ok = client.post("/api/families/payment-proofs", content=two_mb)
        assert ok.status_code == 200
        assert ok.json() == {"size": len(two_mb)}

        proof_limit = RequestSizeLimitMiddleware.PAYMENT_PROOF_MAX_BODY_BYTES
        too_large = client.post(
            "/api/families/payment-proofs",
            headers={"content-length": str(proof_limit + 1)},
            content=b"{}",
        )
        assert too_large.status_code == 413
        assert too_large.json() == {"detail": "REQUEST_TOO_LARGE"}


def test_request_size_limit_blocks_streamed_body_without_content_length() -> None:
    inner = FastAPI()

    @inner.post("/upload")
    async def upload(request: Request) -> dict[str, int]:
        body = await request.body()
        return {"size": len(body)}

    app = RequestSizeLimitMiddleware(inner)
    chunks = [b"a" * 600_000, b"b" * 600_000]
    sent_messages: list[dict[str, object]] = []

    async def receive() -> dict[str, object]:
        if chunks:
            chunk = chunks.pop(0)
            return {"type": "http.request", "body": chunk, "more_body": bool(chunks)}
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message: dict[str, object]) -> None:
        sent_messages.append(message)

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/upload",
        "headers": [],
        "query_string": b"",
    }
    asyncio.run(app(scope, receive, send))
    assert sent_messages[0]["status"] == 413


def test_cors_restricts_methods_and_allows_expected_headers() -> None:
    reset_rate_limiter()
    app = create_app()
    with TestClient(app) as client:
        allowed_preflight = client.options(
            "/api/families",
            headers={
                "Origin": "https://mini.example.com",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "X-Telegram-Init-Data, Content-Type",
            },
        )
        assert allowed_preflight.status_code == 200
        allow_methods = allowed_preflight.headers.get(
            "access-control-allow-methods", ""
        )
        assert "DELETE" not in allow_methods
        assert "PUT" not in allow_methods
        assert "POST" in allow_methods

        disallowed_preflight = client.options(
            "/api/families",
            headers={
                "Origin": "https://mini.example.com",
                "Access-Control-Request-Method": "DELETE",
            },
        )
        assert disallowed_preflight.status_code == 400


def test_rate_limit_rules_cover_browse_health_and_invites() -> None:
    limiter = InMemoryRateLimiter(DEFAULT_RATE_LIMIT_RULES)

    families_rule = limiter.matching_rule(_dummy_request("GET", "/api/families"))
    assert families_rule is not None
    assert families_rule.name == "families_browse"
    assert families_rule.key_by_telegram_user is True

    families_page_rule = limiter.matching_rule(
        _dummy_request("GET", "/api/families/page")
    )
    assert families_page_rule is not None
    assert families_page_rule.name == "families_browse"

    listings_rule = limiter.matching_rule(
        _dummy_request("GET", "/api/marketplace/listings")
    )
    assert listings_rule is not None
    assert listings_rule.name == "listings_browse"
    assert listings_rule.key_by_telegram_user is True

    accounts_rule = limiter.matching_rule(
        _dummy_request("GET", "/api/marketplace/accounts/listings")
    )
    assert accounts_rule is not None
    assert accounts_rule.name == "account_listings_browse"
    assert accounts_rule.key_by_telegram_user is True

    invite_rule = limiter.matching_rule(
        _dummy_request("GET", "/api/families/invites/123456")
    )
    assert invite_rule is not None
    assert invite_rule.key_by_telegram_user is True

    health_rule = limiter.matching_rule(_dummy_request("GET", "/health"))
    ready_rule = limiter.matching_rule(_dummy_request("GET", "/ready"))
    assert health_rule is not None and health_rule.name == "health_endpoints"
    assert ready_rule is not None and ready_rule.name == "health_endpoints"

    me_rule = limiter.matching_rule(_dummy_request("GET", "/api/me"))
    assert me_rule is not None and me_rule.max_requests == 60


def test_input_schemas_reject_unknown_fields_and_invalid_close_dates() -> None:
    with pytest.raises(ValidationError):
        FamilyCreate(
            service_id=uuid4(),
            max_members=4,
            total_price_kzt=4000,
            payment_day=15,
            next_payment_date=date.today() + timedelta(days=10),
            payment_bank="kaspi",
            payment_phone="+77001234567",
            unexpected_field="injected",  # type: ignore[call-arg]
        )

    for schema_cls, kwargs in (
        (FamilyDescriptionUpdate, {"description": "ok", "extra": 1}),
        (FamilyRequestCreate, {"rules_confirmed": True, "extra": 1}),
        (FamilyChatKindUpdate, {"kind": "telegram", "extra": 1}),
        (
            FamilyChatWhatsappUpdate,
            {"url": "https://chat.whatsapp.com/AbCdEf12345", "extra": 1},
        ),
        (MarketplaceRequestCreate, {"amount_gb": 5, "extra": 1}),
        (AccountRequestAction, {"reason": "no", "extra": 1}),
    ):
        with pytest.raises(ValidationError):
            schema_cls(**kwargs)

    with pytest.raises(ValidationError, match="CLOSES_ON_TOO_FAR"):
        FamilyCloseCreate(closes_on=date.today() + timedelta(days=400))


def test_rate_limit_covers_payment_and_member_actions() -> None:
    limiter = InMemoryRateLimiter(DEFAULT_RATE_LIMIT_RULES)
    uid = str(uuid4())

    for action in ("report-paid", "cancel-report", "confirm", "not-received"):
        rule = limiter.matching_rule(
            _dummy_request("POST", f"/api/families/payments/{uid}/{action}")
        )
        assert rule is not None, f"No rule for payment {action}"
        assert rule.name == "family_payment_action"
        assert rule.key_by_telegram_user is True

    for action in (
        "access-provided",
        "remind-access-confirmation",
        "access-issue",
        "access-confirmed",
        "cancel-before-access",
        "leave",
        "remove",
    ):
        rule = limiter.matching_rule(
            _dummy_request("POST", f"/api/families/members/{uid}/{action}")
        )
        assert rule is not None, f"No rule for member {action}"
        assert rule.name == "family_member_action"
        assert rule.key_by_telegram_user is True

    proof_rule = limiter.matching_rule(
        _dummy_request("POST", "/api/families/payment-proofs")
    )
    assert proof_rule is not None
    assert proof_rule.name == "family_payment_proof_upload"
    assert proof_rule.key_by_telegram_user is True

    for path in ("/api/me/profile", "/api/profiles/fox_42"):
        profile_rule = limiter.matching_rule(_dummy_request("GET", path))
        assert profile_rule is not None, f"No rule for {path}"
        assert profile_rule.name == "profile_view"
        assert profile_rule.key_by_telegram_user is True

    rating_rule = limiter.matching_rule(
        _dummy_request("POST", "/api/profiles/fox_42/ratings")
    )
    assert rating_rule is not None
    assert rating_rule.name == "profile_rating_submit"
    assert rating_rule.key_by_telegram_user is True


def test_account_listings_limit_per_seller() -> None:
    from fastapi import HTTPException
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    from subsmarket.core.config import settings
    from subsmarket.core.database import Base, utcnow
    from subsmarket.identity.models import User
    from subsmarket.marketplace.account_listings import (
        _ensure_active_listings_limit,
    )
    from subsmarket.marketplace.account_models import (
        MarketplaceAccountListing,
        MarketplaceAccountService,
    )
    from subsmarket.models import import_models

    import_models()
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with factory() as session:
        user = User(
            telegram_user_id=999888,
            username="limit_seller",
            first_name="Limit",
        )
        svc = MarketplaceAccountService(
            slug="netflix", name="Netflix", is_active=True
        )
        session.add_all([user, svc])
        session.commit()
        session.refresh(user)
        session.refresh(svc)

        max_allowed = settings.marketplace_account_max_active_listings_per_seller
        now = utcnow()
        for idx in range(max_allowed):
            session.add(
                MarketplaceAccountListing(
                    seller_user_id=user.id,
                    service_id=svc.id,
                    title=f"Listing {idx}",
                    price_kzt=1000,
                    status="active",
                    expires_at=now + timedelta(days=30),
                )
            )
        session.commit()

        with pytest.raises(HTTPException) as exc:
            _ensure_active_listings_limit(session, user.id)
        assert exc.value.status_code == 409
        assert exc.value.detail == "ACCOUNT_LISTINGS_LIMIT_REACHED"


def test_name_pool_exhaustion_raises_instead_of_leaking_telegram_id(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    from subsmarket.core.database import Base
    from subsmarket.identity.models import User
    from subsmarket.identity.service import (
        PublicNamePoolExhausted,
        assign_public_name,
    )
    from subsmarket.models import import_models

    monkeypatch.setattr(
        "subsmarket.identity.service._ensure_development_pool",
        lambda db: None,
    )

    import_models()
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with factory() as session:
        user = User(
            telegram_user_id=12345678,
            username="test_fallback",
            first_name="Fallback",
        )
        session.add(user)
        session.commit()
        session.refresh(user)

        with pytest.raises(PublicNamePoolExhausted):
            assign_public_name(session, user)
        assert user.public_name is None


def test_stale_incomplete_idempotency_record_is_reclaimed() -> None:
    from fastapi import HTTPException
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    from subsmarket.core.database import Base, utcnow
    from subsmarket.core.idempotency import (
        STALE_IN_PROGRESS_SECONDS,
        claim_idempotency,
    )
    from subsmarket.core.models import IdempotencyRecord
    from subsmarket.identity.models import User
    from subsmarket.models import import_models

    import_models()
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with factory() as session:
        user = User(telegram_user_id=555001, username="idem_u", first_name="Idem")
        session.add(user)
        session.commit()
        session.refresh(user)

        key = "idem-00000000"
        first = claim_idempotency(
            session,
            user_id=user.id,
            operation="family.create",
            idempotency_key=key,
            payload={"a": 1},
            resource_type="family",
        )
        assert first.record is not None

        # Fresh in-progress record still returns 409
        with pytest.raises(HTTPException) as exc:
            claim_idempotency(
                session,
                user_id=user.id,
                operation="family.create",
                idempotency_key=key,
                payload={"a": 1},
                resource_type="family",
            )
        assert exc.value.status_code == 409
        assert exc.value.detail == "IDEMPOTENCY_REQUEST_IN_PROGRESS"

        # Stale incomplete record (>5 min old) is reclaimed instead of poisoning key
        stale_rec = session.get(IdempotencyRecord, first.record.id)
        assert stale_rec is not None
        stale_rec.created_at = utcnow() - timedelta(
            seconds=STALE_IN_PROGRESS_SECONDS + 10
        )
        session.flush()

        reclaimed = claim_idempotency(
            session,
            user_id=user.id,
            operation="family.create",
            idempotency_key=key,
            payload={"a": 1},
            resource_type="family",
        )
        assert reclaimed.is_replay is False
        assert reclaimed.record is not None
        assert reclaimed.record.id == first.record.id


def test_payment_day_update_blocked_when_members_present() -> None:
    from fastapi import HTTPException
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    from subsmarket.core.database import Base
    from subsmarket.families.creation import update_family_payment_day
    from subsmarket.families.models import Family, FamilyService
    from subsmarket.families.schemas import FamilyPaymentDayUpdate
    from subsmarket.identity.models import User
    from subsmarket.models import import_models

    import_models()
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with factory() as session:
        owner = User(telegram_user_id=111, username="owner", first_name="Owner")
        svc = FamilyService(
            name="Spotify", slug="spotify", category="music", status="active"
        )
        session.add_all([owner, svc])
        session.commit()
        session.refresh(owner)
        session.refresh(svc)

        family = Family(
            owner_user_id=owner.id,
            service_id=svc.id,
            family_type="subscription",
            period="monthly",
            total_price_kzt=3000,
            member_share_kzt=750,
            rounding_delta_kzt=0,
            payment_day=10,
            next_payment_date=date.today() + timedelta(days=5),
            status="active",
            max_members=4,
            active_members_count=2,  # Has 1 member in addition to owner
            has_been_full=False,
        )
        session.add(family)
        session.commit()
        session.refresh(family)

        with pytest.raises(HTTPException) as exc:
            update_family_payment_day(
                session,
                owner,
                family.id,
                FamilyPaymentDayUpdate(
                    payment_day=20,
                    next_payment_date=date.today() + timedelta(days=15),
                ),
            )
        assert exc.value.status_code == 409
        assert exc.value.detail == "FAMILY_PAYMENT_DAY_LOCKED"


def test_access_issues_limit_exceeded() -> None:
    from fastapi import HTTPException
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    from subsmarket.core.database import Base
    from subsmarket.families.access_issues import report_access_issue
    from subsmarket.families.models import (
        Family,
        FamilyAuditLog,
        FamilyMember,
        FamilyService,
    )
    from subsmarket.identity.models import User
    from subsmarket.models import import_models

    import_models()
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with factory() as session:
        owner = User(telegram_user_id=201, username="owner2", first_name="Owner")
        member_user = User(
            telegram_user_id=202, username="member2", first_name="Member"
        )
        svc = FamilyService(
            name="YouTube", slug="youtube", category="video", status="active"
        )
        session.add_all([owner, member_user, svc])
        session.commit()
        session.refresh(owner)
        session.refresh(member_user)
        session.refresh(svc)

        family = Family(
            owner_user_id=owner.id,
            service_id=svc.id,
            family_type="subscription",
            period="monthly",
            total_price_kzt=3000,
            member_share_kzt=750,
            rounding_delta_kzt=0,
            payment_day=10,
            next_payment_date=date.today() + timedelta(days=5),
            status="active",
            max_members=4,
            active_members_count=2,
            has_been_full=False,
        )
        session.add(family)
        session.commit()
        session.refresh(family)

        member = FamilyMember(
            family_id=family.id,
            user_id=member_user.id,
            role="member",
            status="awaiting_confirmation",
        )
        session.add(member)
        session.commit()
        session.refresh(member)

        # Record 3 previous access issue reports in audit log
        for _ in range(3):
            session.add(
                FamilyAuditLog(
                    family_id=family.id,
                    actor_user_id=member_user.id,
                    target_member_id=member.id,
                    action="family_access_issue_reported",
                )
            )
        session.commit()

        # 4th report must raise MAX_ACCESS_ISSUES_REACHED
        with pytest.raises(HTTPException) as exc:
            report_access_issue(session, member_user, member.id)
        assert exc.value.status_code == 409
        assert exc.value.detail == "MAX_ACCESS_ISSUES_REACHED"


def test_production_hides_openapi_and_protects_catalog_endpoints(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import subsmarket.core.observability as observability
    from subsmarket.core.config import settings

    reset_rate_limiter()
    monkeypatch.setattr(observability, "_configured", False)
    monkeypatch.setattr(settings, "sentry_dsn", None)
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "dev_auth_enabled", False)
    monkeypatch.setattr(settings, "cors_allowed_origins", "https://subsmarket.xyz")
    monkeypatch.setattr(settings, "telegram_webhook_secret", "prod-webhook-secret")
    monkeypatch.setattr(
        settings, "payment_requisite_secret", "prod-payment-secret-not-default"
    )
    monkeypatch.setattr(settings, "internal_job_token", "prod-internal-job-token")
    monkeypatch.setattr(settings, "marketplace_gb_enabled", True)
    monkeypatch.setattr(settings, "marketplace_accounts_enabled", True)

    prod_app = create_app()
    with TestClient(prod_app) as client:
        for doc_path in ("/openapi.json", "/docs", "/redoc"):
            doc_resp = client.get(doc_path)
            assert doc_resp.status_code == 404, doc_path

        for catalog_path in (
            "/api/catalog/family-services",
            "/api/marketplace/operators",
            "/api/marketplace/accounts/services",
        ):
            cat_resp = client.get(catalog_path)
            assert cat_resp.status_code == 401, catalog_path
            assert cat_resp.json()["detail"] == "TELEGRAM_INIT_DATA_REQUIRED"
