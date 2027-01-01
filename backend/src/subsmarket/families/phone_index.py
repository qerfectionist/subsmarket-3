from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from subsmarket.families.crypto import (
    canonicalize_payment_phone,
    compute_payment_phone_hmac,
    decrypt_payment_requisite,
    encrypt_payment_requisite,
)
from subsmarket.families.models import FamilyPaymentRequisite


def backfill_payment_phone_hmacs(
    db: Session,
    *,
    force_recompute: bool = False,
    reencrypt: bool = False,
) -> int:
    """Populate missing or rotated phone_hmac blind indexes on existing requisites."""
    stmt = select(FamilyPaymentRequisite)
    if not force_recompute and not reencrypt:
        stmt = stmt.where(FamilyPaymentRequisite.phone_hmac.is_(None))

    rows = list(db.scalars(stmt).all())
    updated = 0
    for row in rows:
        raw_phone = decrypt_payment_requisite(row.encrypted_phone)
        canonical_phone = canonicalize_payment_phone(raw_phone)
        expected_hmac = compute_payment_phone_hmac(canonical_phone)
        changed = False
        if row.phone_hmac != expected_hmac:
            row.phone_hmac = expected_hmac
            changed = True
        if reencrypt:
            row.encrypted_phone = encrypt_payment_requisite(canonical_phone)
            if row.encrypted_recipient_name:
                raw_name = decrypt_payment_requisite(row.encrypted_recipient_name)
                row.encrypted_recipient_name = encrypt_payment_requisite(raw_name)
            changed = True
        if changed:
            updated += 1

    if updated:
        db.flush()
    return updated
