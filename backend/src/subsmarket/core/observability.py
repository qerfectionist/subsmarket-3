from __future__ import annotations

import inspect
import os
from typing import Any

from subsmarket.core.config import settings

_configured = False


def configure_sentry() -> bool:
    """Enable Sentry only when production env provides a DSN."""
    global _configured
    if _configured:
        return True
    if settings.app_env != "production":
        return False
    if not settings.sentry_dsn:
        return False

    import sentry_sdk
    from sentry_sdk.integrations.fastapi import FastApiIntegration
    from sentry_sdk.integrations.sqlalchemy import SqlalchemyIntegration

    fastapi_params = inspect.signature(FastApiIntegration.__init__).parameters.values()
    supports_tx_style = any(
        param.name == "transaction_style"
        or param.kind is inspect.Parameter.VAR_KEYWORD
        for param in fastapi_params
    )
    fastapi_integration = (
        FastApiIntegration(transaction_style="endpoint")
        if supports_tx_style
        else FastApiIntegration()
    )

    init_kwargs: dict[str, Any] = {
        "dsn": settings.sentry_dsn,
        "environment": settings.app_env,
        "send_default_pii": settings.sentry_send_default_pii,
        "traces_sample_rate": settings.sentry_traces_sample_rate,
        "integrations": [
            fastapi_integration,
            SqlalchemyIntegration(),
        ],
    }
    release = settings.sentry_release or os.getenv("RENDER_GIT_COMMIT")
    if release:
        init_kwargs["release"] = release

    sentry_sdk.init(**init_kwargs)
    _configured = True
    return True
