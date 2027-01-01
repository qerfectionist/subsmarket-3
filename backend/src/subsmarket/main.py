from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from subsmarket.bot.api import router as bot_router
from subsmarket.bot.set_webhook import ensure_webhook_on_startup
from subsmarket.catalog.api import router as catalog_router
from subsmarket.core.api import router as core_router
from subsmarket.core.config import (
    DEFAULT_INTERNAL_JOB_TOKEN,
    DEFAULT_PAYMENT_REQUISITE_SECRET,
    settings,
)
from subsmarket.core.observability import configure_sentry
from subsmarket.core.rate_limit import RateLimitMiddleware
from subsmarket.core.security_headers import (
    RequestSizeLimitMiddleware,
    SecurityHeadersMiddleware,
)
from subsmarket.dev.api import router as dev_router
from subsmarket.families.api import router as families_router
from subsmarket.identity.api import router as identity_router
from subsmarket.identity.telegram import verified_telegram_user_id
from subsmarket.jobs.api import router as jobs_router
from subsmarket.marketplace.account_api import router as account_marketplace_router
from subsmarket.marketplace.api import router as marketplace_router


def validate_runtime_settings() -> None:
    if settings.dev_auth_enabled and not settings.is_development:
        raise RuntimeError("DEV_AUTH_ENABLED must be false outside development")
    if settings.is_development:
        return
    if not settings.cors_origins or "*" in settings.cors_origins:
        raise RuntimeError(
            "CORS_ALLOWED_ORIGINS must be explicitly configured without '*' "
            "outside development"
        )
    if not settings.telegram_webhook_secret:
        raise RuntimeError("TELEGRAM_WEBHOOK_SECRET is required outside development")
    if settings.payment_requisite_secret == DEFAULT_PAYMENT_REQUISITE_SECRET:
        raise RuntimeError(
            "PAYMENT_REQUISITE_SECRET must not use the development default "
            "outside development"
        )
    if (
        not settings.internal_job_token
        or settings.internal_job_token == DEFAULT_INTERNAL_JOB_TOKEN
    ):
        raise RuntimeError(
            "INTERNAL_JOB_TOKEN is required and must not use the development "
            "default outside development"
        )


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    ensure_webhook_on_startup()
    yield


def create_app() -> FastAPI:
    validate_runtime_settings()
    configure_sentry()
    app = FastAPI(
        title="SubsMarket API",
        version="0.1.0",
        docs_url="/docs" if settings.is_development else None,
        redoc_url="/redoc" if settings.is_development else None,
        openapi_url="/openapi.json" if settings.is_development else None,
        lifespan=_lifespan,
    )
    app.add_middleware(RequestSizeLimitMiddleware)
    app.add_middleware(
        RateLimitMiddleware,
        telegram_user_id_resolver=verified_telegram_user_id,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
        allow_headers=[
            "Content-Type",
            "Idempotency-Key",
            "X-Telegram-Init-Data",
            "X-Internal-Job-Token",
            "X-Telegram-Bot-Api-Secret-Token",
            "X-Dev-Telegram-User-Id",
            "X-Dev-Telegram-Username",
            "X-Dev-Telegram-First-Name",
        ],
    )
    app.add_middleware(SecurityHeadersMiddleware)

    app.include_router(core_router)
    app.include_router(identity_router)
    app.include_router(catalog_router)
    app.include_router(families_router)
    app.include_router(marketplace_router)
    app.include_router(account_marketplace_router)
    app.include_router(jobs_router)
    app.include_router(bot_router)
    if settings.is_development and settings.dev_auth_enabled:
        app.include_router(dev_router)
    return app


app = create_app()
