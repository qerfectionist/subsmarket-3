from __future__ import annotations

import logging

import httpx

from subsmarket.core.config import settings

logger = logging.getLogger(__name__)
REQUIRED_WEBHOOK_UPDATES = ("message", "callback_query")


def build_set_webhook_payload() -> dict[str, object]:
    if not settings.telegram_webhook_url:
        raise RuntimeError("TELEGRAM_WEBHOOK_URL_NOT_CONFIGURED")

    payload: dict[str, object] = {
        "url": settings.telegram_webhook_url,
        "allowed_updates": list(REQUIRED_WEBHOOK_UPDATES),
        "drop_pending_updates": settings.telegram_webhook_drop_pending_updates,
    }
    if settings.telegram_webhook_secret:
        payload["secret_token"] = settings.telegram_webhook_secret
    return payload


def set_webhook() -> dict[str, object]:
    if not settings.telegram_bot_token:
        raise RuntimeError("TELEGRAM_BOT_TOKEN_NOT_CONFIGURED")

    try:
        response = httpx.post(
            f"https://api.telegram.org/bot{settings.telegram_bot_token}/setWebhook",
            json=build_set_webhook_payload(),
            timeout=10.0,
        )
        response.raise_for_status()
    except httpx.HTTPError as exc:
        raise RuntimeError(
            f"TELEGRAM_SET_WEBHOOK_HTTP_ERROR: {type(exc).__name__}"
        ) from None
    payload = response.json()
    if not payload.get("ok"):
        raise RuntimeError(f"TELEGRAM_SET_WEBHOOK_FAILED: {payload}")
    return payload


def ensure_webhook_on_startup() -> bool:
    """Idempotently register the production Telegram webhook on app startup."""
    if (
        settings.is_development
        or not settings.telegram_bot_token
        or not settings.telegram_webhook_url
        or not settings.telegram_webhook_secret
    ):
        return False

    expected_url = settings.telegram_webhook_url.rstrip("/")
    try:
        info_response = httpx.get(
            f"https://api.telegram.org/bot{settings.telegram_bot_token}/getWebhookInfo",
            timeout=5.0,
        )
        info_response.raise_for_status()
        info_payload = info_response.json()
        result = info_payload.get("result") if info_payload.get("ok") else None
        if isinstance(result, dict):
            current_url = str(result.get("url") or "").rstrip("/")
            allowed = result.get("allowed_updates") or []
            if (
                current_url == expected_url
                and all(update in allowed for update in REQUIRED_WEBHOOK_UPDATES)
                and not result.get("last_error_message")
            ):
                return False
        set_webhook()
        logger.info("Telegram webhook registered on startup")
        return True
    except Exception as exc:
        logger.warning(
            "Telegram webhook startup sync failed: %s",
            type(exc).__name__,
        )
        return False


def main() -> None:
    result = set_webhook()
    print(result)


if __name__ == "__main__":
    main()
