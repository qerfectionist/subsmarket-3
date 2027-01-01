from __future__ import annotations

import re

from fastapi import HTTPException

_TELEGRAM_HANDLE_RE = re.compile(r"(?<!\w)@[A-Za-z][A-Za-z0-9_]{3,31}\b")
_EXTERNAL_LINK_RE = re.compile(
    r"(?:https?://|t\.me/|telegram\.me/|wa\.me/|chat\.whatsapp\.com/)",
    re.IGNORECASE,
)
_KZ_PHONE_RE = re.compile(
    r"(?<!\d)(?:\+?7|8)[\s\-().]*7\d{2}[\s\-().]*\d{3}[\s\-().]*\d{2}[\s\-().]*\d{2}(?!\d)"
)


def has_offplatform_contacts(text: str | None) -> bool:
    """Return True if text embeds Telegram handles, URLs, or phone numbers."""
    if not text:
        return False
    return bool(
        _TELEGRAM_HANDLE_RE.search(text)
        or _EXTERNAL_LINK_RE.search(text)
        or _KZ_PHONE_RE.search(text)
    )


def validate_no_offplatform_contacts(text: str | None) -> None:
    """Reject off-platform contact spam in public descriptions and rules."""
    if has_offplatform_contacts(text):
        raise HTTPException(status_code=422, detail="DESCRIPTION_CONTACTS_FORBIDDEN")
