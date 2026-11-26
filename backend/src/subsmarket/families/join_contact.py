"""Informational service rules for family join screens.

SubsMarket never collects Apple ID, Gmail, email, phone numbers, or gating
rule-confirmation checkboxes before a request is approved: service rules
are shown for information inside the card's (!) trigger, and invite details
are shared directly in private Telegram chat after approval.
"""

from __future__ import annotations

from typing import Any

from subsmarket.catalog.models import FamilyService
from subsmarket.families.crypto import decrypt_payment_requisite
from subsmarket.families.schemas import FamilyJoinInfoOut


def _strings(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item) for item in value if str(item).strip()]


def service_join_info(service: FamilyService) -> FamilyJoinInfoOut:
    metadata = service.service_metadata or {}
    return FamilyJoinInfoOut(
        contact_kind=None,
        rules=_strings(metadata.get("rules")),
        confirm=None,
    )


def check_join_request(
    service: FamilyService, *, contact: str | None, rules_confirmed: bool
) -> tuple[str | None, str | None]:
    """Informational-only: never requires invite contacts or rule checkboxes."""
    del service, contact, rules_confirmed
    return None, None


def read_join_contact(encrypted: str | None) -> str | None:
    return decrypt_payment_requisite(encrypted) if encrypted else None
