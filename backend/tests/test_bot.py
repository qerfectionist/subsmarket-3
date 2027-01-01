from collections.abc import Iterator

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from subsmarket.bot.api import verify_webhook_secret
from subsmarket.bot.service import START_MESSAGE, handle_telegram_update
from subsmarket.bot.set_webhook import (
    build_set_webhook_payload,
    ensure_webhook_on_startup,
    set_webhook,
)
from subsmarket.core.config import settings
from subsmarket.core.database import Base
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


class FakeSender:
    def __init__(self) -> None:
        self.messages: list[tuple[int, str]] = []

    def send_message(self, telegram_user_id: int, text: str) -> None:
        self.messages.append((telegram_user_id, text))


def test_bot_start_sends_mini_app_intro() -> None:
    sender = FakeSender()
    result = handle_telegram_update(
        {
            "message": {
                "chat": {"id": 700001, "type": "private"},
                "text": "/start",
            }
        },
        sender=sender,
    )

    assert result["ok"] is True
    assert result["handled"] is True
    assert result["action"] == "START_SENT"
    assert sender.messages == [(700001, START_MESSAGE)]


def test_bot_ignores_channel_updates() -> None:
    sender = FakeSender()
    result = handle_telegram_update(
        {
            "message": {
                "chat": {"id": -1001, "type": "channel"},
                "text": "/start",
            }
        },
        sender=sender,
    )

    assert result["ok"] is True
    assert result["handled"] is False
    assert result["reason"] == "NON_PRIVATE_CHAT"
    assert sender.messages == []


def test_bot_ignores_ordinary_group_messages(db: Session) -> None:
    sender = FakeSender()
    result = handle_telegram_update(
        {
            "message": {
                "chat": {"id": -1001, "type": "group"},
                "text": "/start",
            }
        },
        db=db,
        sender=sender,
    )

    assert result["ok"] is True
    assert result["handled"] is False
    assert result["reason"] == "GROUP_MESSAGE_IGNORED"
    assert sender.messages == []


def test_webhook_secret_is_required_in_production(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "telegram_webhook_secret", None)

    with pytest.raises(HTTPException) as exc:
        verify_webhook_secret(None)

    assert exc.value.status_code == 403
    assert exc.value.detail == "TELEGRAM_WEBHOOK_SECRET_REQUIRED"


def test_webhook_secret_dev_bypass_logs_warning(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setattr(settings, "app_env", "development")
    monkeypatch.setattr(settings, "telegram_webhook_secret", None)

    verify_webhook_secret(None)

    assert "accepting unsigned development webhook request" in caplog.text


def test_webhook_secret_must_match(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "telegram_webhook_secret", "secret")

    with pytest.raises(HTTPException) as exc:
        verify_webhook_secret("wrong")

    assert exc.value.status_code == 403
    assert exc.value.detail == "TELEGRAM_WEBHOOK_SECRET_INVALID"


def test_webhook_secret_accepts_valid_header(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "telegram_webhook_secret", "secret")

    verify_webhook_secret("secret")


def test_set_webhook_payload_uses_secret_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        settings,
        "telegram_webhook_url",
        "https://api.example.com/api/telegram/webhook",
    )
    monkeypatch.setattr(settings, "telegram_webhook_secret", "secret")
    monkeypatch.setattr(settings, "telegram_webhook_drop_pending_updates", True)

    payload = build_set_webhook_payload()

    assert payload == {
        "url": "https://api.example.com/api/telegram/webhook",
        "allowed_updates": ["message", "callback_query"],
        "drop_pending_updates": True,
        "secret_token": "secret",
    }


def test_set_webhook_http_errors_do_not_expose_bot_token(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    bot_token = "123456:secret-token"
    monkeypatch.setattr(settings, "telegram_bot_token", bot_token)
    monkeypatch.setattr(
        settings,
        "telegram_webhook_url",
        "https://api.example.com/api/telegram/webhook",
    )

    def fake_post(
        url: str,
        *,
        json: dict[str, object],
        timeout: float,
    ) -> httpx.Response:
        request = httpx.Request("POST", url)
        raise httpx.ConnectError(f"connect failed for {url}", request=request)

    monkeypatch.setattr("subsmarket.bot.set_webhook.httpx.post", fake_post)

    with pytest.raises(RuntimeError) as exc:
        set_webhook()

    message = str(exc.value)
    assert message == "TELEGRAM_SET_WEBHOOK_HTTP_ERROR: ConnectError"
    assert bot_token not in message


def test_webhook_endpoint_requires_valid_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "telegram_webhook_secret", "secret")

    with TestClient(app) as client:
        response = client.post("/api/telegram/webhook", json={"update_id": 1})

    assert response.status_code == 403
    assert response.json()["detail"] == "TELEGRAM_WEBHOOK_SECRET_INVALID"


def test_webhook_endpoint_calls_handler(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    called: list[dict] = []

    def fake_handler(update: dict, **kwargs: object) -> dict:
        called.append(update)
        return {"ok": True, "handled": True}

    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "telegram_webhook_secret", "secret")
    monkeypatch.setattr("subsmarket.bot.api.handle_telegram_update", fake_handler)

    with TestClient(app) as client:
        response = client.post(
            "/api/telegram/webhook",
            headers={"X-Telegram-Bot-Api-Secret-Token": "secret"},
            json={"update_id": 1},
        )

    assert response.status_code == 200
    assert response.json() == {"ok": True, "handled": True}
    assert called == [{"update_id": 1}]


def test_ensure_webhook_on_startup_registers_when_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "telegram_bot_token", "123456:secret")
    monkeypatch.setattr(
        settings,
        "telegram_webhook_url",
        "https://api.example.com/api/telegram/webhook",
    )
    monkeypatch.setattr(settings, "telegram_webhook_secret", "webhook-secret")

    def fake_get(url: str, *, timeout: float) -> httpx.Response:
        return httpx.Response(
            200,
            json={"ok": True, "result": {"url": "", "allowed_updates": []}},
            request=httpx.Request("GET", url),
        )

    posted: list[dict[str, object]] = []

    def fake_post(
        url: str, *, json: dict[str, object], timeout: float
    ) -> httpx.Response:
        posted.append(json)
        return httpx.Response(
            200,
            json={"ok": True, "result": True},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr("subsmarket.bot.set_webhook.httpx.get", fake_get)
    monkeypatch.setattr("subsmarket.bot.set_webhook.httpx.post", fake_post)

    assert ensure_webhook_on_startup() is True
    assert len(posted) == 1
    assert posted[0]["url"] == "https://api.example.com/api/telegram/webhook"
    assert posted[0]["secret_token"] == "webhook-secret"


def test_ensure_webhook_on_startup_skips_when_already_matching(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "telegram_bot_token", "123456:secret")
    monkeypatch.setattr(
        settings,
        "telegram_webhook_url",
        "https://api.example.com/api/telegram/webhook",
    )
    monkeypatch.setattr(settings, "telegram_webhook_secret", "webhook-secret")

    def fake_get(url: str, *, timeout: float) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "ok": True,
                "result": {
                    "url": "https://api.example.com/api/telegram/webhook",
                    "allowed_updates": ["message", "callback_query"],
                },
            },
            request=httpx.Request("GET", url),
        )

    def fail_post(*args: object, **kwargs: object) -> httpx.Response:
        raise AssertionError("setWebhook should not be called when already matching")

    monkeypatch.setattr("subsmarket.bot.set_webhook.httpx.get", fake_get)
    monkeypatch.setattr("subsmarket.bot.set_webhook.httpx.post", fail_post)

    assert ensure_webhook_on_startup() is False


def test_ensure_webhook_on_startup_reregisters_when_callback_query_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "telegram_bot_token", "123456:secret")
    monkeypatch.setattr(
        settings,
        "telegram_webhook_url",
        "https://api.example.com/api/telegram/webhook",
    )
    monkeypatch.setattr(settings, "telegram_webhook_secret", "webhook-secret")

    def fake_get(url: str, *, timeout: float) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "ok": True,
                "result": {
                    "url": "https://api.example.com/api/telegram/webhook",
                    "allowed_updates": ["message"],
                },
            },
            request=httpx.Request("GET", url),
        )

    posted: list[dict[str, object]] = []

    def fake_post(
        url: str, *, json: dict[str, object], timeout: float
    ) -> httpx.Response:
        posted.append(json)
        return httpx.Response(
            200,
            json={"ok": True, "result": True},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr("subsmarket.bot.set_webhook.httpx.get", fake_get)
    monkeypatch.setattr("subsmarket.bot.set_webhook.httpx.post", fake_post)

    assert ensure_webhook_on_startup() is True
    assert len(posted) == 1
    assert posted[0]["allowed_updates"] == ["message", "callback_query"]


def test_webhook_endpoint_processes_moderation_callback_query(
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from datetime import timedelta

    from subsmarket.catalog.models import FamilyService
    from subsmarket.core.database import get_auth_db, get_db, kz_today
    from subsmarket.families.moderation import upload_payment_proof
    from subsmarket.families.schemas import FamilyCreate
    from subsmarket.families.service import create_family
    from subsmarket.identity.models import User

    tiny_png_b64 = (
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAA"
        "fFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    )
    service = FamilyService(
        slug="webhook-yearly-svc",
        name="Webhook Yearly",
        family_type="subscription",
        category="video_streaming",
        max_members=4,
        supported_periods=["monthly", "yearly"],
        status="active",
        service_metadata={},
    )
    owner = User(
        telegram_user_id=710001,
        username="yearly_owner",
        first_name="Owner",
        is_trusted_organizer=True,
    )
    db.add_all([service, owner])
    db.commit()

    proof = upload_payment_proof(
        db,
        owner,
        content_base64=tiny_png_b64,
        content_type="image/png",
    )
    family = create_family(
        db,
        owner,
        FamilyCreate(
            service_id=service.id,
            period="yearly",
            max_members=4,
            total_price_kzt=12000,
            payment_day=15,
            next_payment_date=kz_today() + timedelta(days=365),
            payment_bank="kaspi",
            payment_phone="+77015556677",
            payment_proof_id=proof.id,
        ),
        notify_admins=False,
    )
    db.commit()
    assert family.status == "pending_review"

    api_calls: list[tuple[str, dict]] = []

    class DummyTelegramApi:
        def call(self, method: str, payload: dict) -> dict:
            api_calls.append((method, payload))
            return {"ok": True, "result": {}}

    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "telegram_webhook_secret", "secret")
    monkeypatch.setattr(settings, "telegram_admin_ids", "999001")
    monkeypatch.setattr("subsmarket.bot.service.HttpTelegramApi", DummyTelegramApi)

    def _override_db() -> Iterator[Session]:
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_auth_db] = _override_db
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/telegram/webhook",
                headers={"X-Telegram-Bot-Api-Secret-Token": "secret"},
                json={
                    "update_id": 42,
                    "callback_query": {
                        "id": "cb-1",
                        "from": {"id": 999001},
                        "data": f"mod_approve:{family.id}",
                        "message": {
                            "chat": {"id": 999001},
                            "message_id": 77,
                            "caption": "Проверка годовой семьи",
                        },
                    },
                },
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    body = response.json()
    assert body["ok"] is True
    assert body["handled"] is True
    assert body["action"] == "FAMILY_MODERATION_APPROVED"
    db.refresh(family)
    assert family.status == "active"
    assert [method for method, _ in api_calls] == [
        "answerCallbackQuery",
        "editMessageCaption",
    ]
