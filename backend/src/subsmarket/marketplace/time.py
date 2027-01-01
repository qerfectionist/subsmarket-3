from __future__ import annotations

from datetime import datetime, timedelta
from typing import Protocol

from subsmarket.core.config import settings

# Kept for existing marketplace imports; the helper lives in core.database.
from subsmarket.core.database import as_utc


class _ExpirableRequest(Protocol):
    status: str
    created_at: datetime


def is_gb_request_expired(request: _ExpirableRequest, now: datetime) -> bool:
    """Return True when a pending GB request has passed its response TTL."""
    if request.status != "pending":
        return False
    ttl = timedelta(minutes=settings.marketplace_gb_request_ttl_minutes)
    return as_utc(request.created_at) + ttl <= now


def is_account_request_expired(request: _ExpirableRequest, now: datetime) -> bool:
    """Return True when a pending account request has passed its response TTL."""
    if request.status != "pending":
        return False
    ttl = timedelta(minutes=settings.marketplace_account_request_ttl_minutes)
    return as_utc(request.created_at) + ttl <= now


__all__ = ["as_utc", "is_account_request_expired", "is_gb_request_expired"]
