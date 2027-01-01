"""Yearly family payment proof upload, storage, and Telegram bot moderation."""

from __future__ import annotations

import base64
import binascii
import hashlib
import logging
from typing import Literal
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from subsmarket.bot.telegram_api import HttpTelegramApi, TelegramApi, TelegramApiError
from subsmarket.core.config import settings
from subsmarket.core.database import SessionLocal, session_scope, utcnow
from subsmarket.families.audit import record_family_audit_event
from subsmarket.families.models import Family, FamilyPaymentProof
from subsmarket.identity.models import User
from subsmarket.notifications.service import enqueue_notification

logger = logging.getLogger(__name__)

MAX_PAYMENT_PROOF_BYTES = 5 * 1024 * 1024
ALLOWED_PROOF_MIME_TYPES = {"image/png", "image/jpeg", "image/webp"}
_MIME_EXTENSIONS = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
}


def parse_admin_telegram_ids() -> set[int]:
    """Return configured Telegram user IDs allowed to moderate yearly families."""
    ids: set[int] = set()
    for chunk in settings.telegram_admin_ids.split(","):
        cleaned = chunk.strip()
        if cleaned.lstrip("-").isdigit():
            ids.add(int(cleaned))
    return ids


def _detect_image_mime(data: bytes) -> str | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _decode_proof_bytes(content_base64: str, declared_mime: str) -> tuple[bytes, str]:
    raw_value = content_base64.strip()
    if raw_value.startswith("data:"):
        header, _, encoded = raw_value.partition(",")
        if ";base64" not in header.lower():
            raise HTTPException(status_code=400, detail="INVALID_PAYMENT_PROOF_FORMAT")
        raw_value = encoded
    try:
        raw_bytes = base64.b64decode(raw_value, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(
            status_code=400, detail="INVALID_PAYMENT_PROOF_FORMAT"
        ) from exc

    if not raw_bytes:
        raise HTTPException(status_code=400, detail="EMPTY_PAYMENT_PROOF")
    if len(raw_bytes) > MAX_PAYMENT_PROOF_BYTES:
        raise HTTPException(status_code=400, detail="PAYMENT_PROOF_TOO_LARGE")

    detected_mime = _detect_image_mime(raw_bytes)
    if (
        detected_mime is None
        or declared_mime not in ALLOWED_PROOF_MIME_TYPES
        or detected_mime != declared_mime
    ):
        raise HTTPException(status_code=400, detail="INVALID_PAYMENT_PROOF_FORMAT")
    return raw_bytes, detected_mime


def upload_payment_proof(
    db: Session,
    user: User,
    *,
    content_base64: str,
    content_type: str,
) -> FamilyPaymentProof:
    """Validate and persist payment screenshot before family creation."""
    if not user.username:
        raise HTTPException(status_code=409, detail="TELEGRAM_USERNAME_REQUIRED")
    if not user.is_trusted_organizer:
        raise HTTPException(status_code=403, detail="TRUSTED_ORGANIZER_REQUIRED")

    file_bytes, mime_type = _decode_proof_bytes(content_base64, content_type)
    digest = hashlib.sha256(file_bytes).hexdigest()
    proof = FamilyPaymentProof(
        uploader_user_id=user.id,
        content_type=mime_type,
        file_size=len(file_bytes),
        sha256=digest,
        file_data=file_bytes,
        status="uploaded",
    )
    db.add(proof)
    db.flush()
    db.refresh(proof)
    return proof


def attach_payment_proof_to_family(
    db: Session,
    user: User,
    family: Family,
    proof_id: UUID,
) -> FamilyPaymentProof:
    """Attach an uploaded payment screenshot to a newly created yearly family."""
    proof = db.scalar(
        select(FamilyPaymentProof)
        .where(FamilyPaymentProof.id == proof_id)
        .with_for_update()
    )
    if proof is None:
        raise HTTPException(status_code=404, detail="PAYMENT_PROOF_NOT_FOUND")
    if proof.uploader_user_id != user.id:
        raise HTTPException(status_code=403, detail="PAYMENT_PROOF_FORBIDDEN")
    if proof.family_id is not None or proof.status != "uploaded":
        raise HTTPException(status_code=409, detail="PAYMENT_PROOF_ALREADY_USED")

    proof.family_id = family.id
    proof.status = "pending"
    db.flush()
    return proof


def notify_admins_for_yearly_family(
    db: Session,
    family: Family,
    proof: FamilyPaymentProof,
    *,
    api: TelegramApi | None = None,
) -> None:
    """Send the stored screenshot to configured Telegram moderators for approval."""
    admin_ids = sorted(parse_admin_telegram_ids())
    if not admin_ids or not settings.telegram_bot_token and api is None:
        return

    bot_api = api or HttpTelegramApi()
    owner_tag = (
        f"@{family.owner.username}"
        if family.owner.username
        else family.owner.first_name
    )
    caption = (
        f"Проверка годовой семьи\n"
        f"Сервис: {family.service.name}\n"
        f"Владелец: {owner_tag}\n"
        f"Сумма: {family.total_price_kzt} ₸ / год ({family.max_members} мест)\n"
        f"Оплачено до: {family.next_payment_date.isoformat()}\n"
        f"ID: {family.id}"
    )
    reply_markup = {
        "inline_keyboard": [
            [
                {"text": "Одобрить", "callback_data": f"mod_approve:{family.id}"},
                {"text": "Отклонить", "callback_data": f"mod_reject:{family.id}"},
            ]
        ]
    }
    ext = _MIME_EXTENSIONS.get(proof.content_type, "png")
    filename = f"payment-proof-{family.id}.{ext}"

    for admin_id in admin_ids:
        try:
            result = bot_api.send_photo(
                chat_id=admin_id,
                photo_bytes=proof.file_data,
                filename=filename,
                content_type=proof.content_type,
                caption=caption,
                reply_markup=reply_markup,
            )
            photos = result.get("photo")
            if isinstance(photos, list) and photos and not proof.telegram_file_id:
                last_photo = photos[-1]
                if isinstance(last_photo, dict) and isinstance(
                    last_photo.get("file_id"), str
                ):
                    proof.telegram_file_id = last_photo["file_id"]
        except TelegramApiError as exc:
            logger.warning(
                "Failed to send yearly payment proof %s to admin %s: %s",
                family.id,
                admin_id,
                exc,
            )
    db.flush()


def notify_admins_for_yearly_family_background(
    family_id: UUID,
    *,
    api: TelegramApi | None = None,
) -> None:
    """Send yearly payment proof to admins outside the request DB transaction."""
    admin_ids = sorted(parse_admin_telegram_ids())
    if not admin_ids or (not settings.telegram_bot_token and api is None):
        return

    with SessionLocal() as db:
        family = db.get(Family, family_id)
        if family is None:
            return
        proof = db.scalar(
            select(FamilyPaymentProof).where(
                FamilyPaymentProof.family_id == family.id
            )
        )
        if proof is None:
            return
        owner_tag = (
            f"@{family.owner.username}"
            if family.owner.username
            else family.owner.first_name
        )
        caption = (
            f"Проверка годовой семьи\n"
            f"Сервис: {family.service.name}\n"
            f"Владелец: {owner_tag}\n"
            f"Сумма: {family.total_price_kzt} ₸ / год ({family.max_members} мест)\n"
            f"Оплачено до: {family.next_payment_date.isoformat()}\n"
            f"ID: {family.id}"
        )
        ext = _MIME_EXTENSIONS.get(proof.content_type, "png")
        filename = f"payment-proof-{family.id}.{ext}"
        photo_bytes = bytes(proof.file_data)
        content_type = proof.content_type
        proof_id = proof.id
        existing_file_id = proof.telegram_file_id

    reply_markup = {
        "inline_keyboard": [
            [
                {"text": "Одобрить", "callback_data": f"mod_approve:{family_id}"},
                {"text": "Отклонить", "callback_data": f"mod_reject:{family_id}"},
            ]
        ]
    }
    bot_api = api or HttpTelegramApi()
    captured_file_id: str | None = existing_file_id

    for admin_id in admin_ids:
        try:
            result = bot_api.send_photo(
                chat_id=admin_id,
                photo_bytes=photo_bytes,
                filename=filename,
                content_type=content_type,
                caption=caption,
                reply_markup=reply_markup,
            )
            photos = result.get("photo")
            if isinstance(photos, list) and photos and not captured_file_id:
                last_photo = photos[-1]
                if isinstance(last_photo, dict) and isinstance(
                    last_photo.get("file_id"), str
                ):
                    captured_file_id = last_photo["file_id"]
        except TelegramApiError as exc:
            logger.warning(
                "Failed to send yearly payment proof %s to admin %s: %s",
                family_id,
                admin_id,
                exc,
            )

    if captured_file_id and not existing_file_id:
        with session_scope() as db:
            record_payment_proof_telegram_file_id(db, proof_id, captured_file_id)


def record_payment_proof_telegram_file_id(
    db: Session,
    proof_id: UUID,
    telegram_file_id: str,
) -> None:
    """Persist Telegram file_id returned after sending proof to moderators."""
    proof_row = db.get(FamilyPaymentProof, proof_id)
    if proof_row is not None and not proof_row.telegram_file_id:
        proof_row.telegram_file_id = telegram_file_id
        db.flush()


def moderate_yearly_family(
    db: Session,
    family_id: UUID,
    *,
    decision: Literal["approve", "reject"],
    moderator_telegram_id: int | None = None,
    reason: str | None = None,
) -> Family:
    """Approve or reject a yearly family that is currently pending review."""
    family = db.scalar(select(Family).where(Family.id == family_id).with_for_update())
    if family is None:
        raise HTTPException(status_code=404, detail="FAMILY_NOT_FOUND")
    if family.status != "pending_review":
        raise HTTPException(status_code=409, detail="FAMILY_NOT_PENDING_REVIEW")

    proof = db.scalar(
        select(FamilyPaymentProof)
        .where(FamilyPaymentProof.family_id == family.id)
        .with_for_update()
    )
    now = utcnow()
    old_status = family.status

    if decision == "approve":
        family.status = "active"
        family.payment_proof_verified_at = now
        if proof is not None:
            proof.status = "approved"
            proof.reviewed_by_telegram_id = moderator_telegram_id
            proof.reviewed_at = now
            proof.rejection_reason = None
        record_family_audit_event(
            db,
            family_id=family.id,
            action="family_moderation_approved",
            old_status=old_status,
            new_status=family.status,
            details={"moderator_telegram_id": moderator_telegram_id},
        )
        enqueue_notification(
            db,
            recipient_user_id=family.owner_user_id,
            event_type="family_moderation_approved",
            payload={
                "family_id": str(family.id),
                "message": (
                    f"Годовая семья {family.service.name} прошла проверку "
                    "и опубликована в Маркете."
                ),
            },
        )
    else:
        family.status = "rejected"
        if proof is not None:
            proof.status = "rejected"
            proof.reviewed_by_telegram_id = moderator_telegram_id
            proof.reviewed_at = now
            proof.rejection_reason = reason
        record_family_audit_event(
            db,
            family_id=family.id,
            action="family_moderation_rejected",
            old_status=old_status,
            new_status=family.status,
            details={
                "moderator_telegram_id": moderator_telegram_id,
                "reason": reason,
            },
        )
        enqueue_notification(
            db,
            recipient_user_id=family.owner_user_id,
            event_type="family_moderation_rejected",
            payload={
                "family_id": str(family.id),
                "message": (
                    f"Годовая семья {family.service.name} не прошла проверку "
                    "скриншота оплаты."
                ),
            },
        )

    db.flush()
    db.refresh(family)
    return family


def get_family_payment_proof_for_viewer(
    db: Session,
    user: User,
    family_id: UUID,
) -> FamilyPaymentProof:
    """Return stored payment proof image for the family owner or an admin."""
    family = db.get(Family, family_id)
    if family is None:
        raise HTTPException(status_code=404, detail="FAMILY_NOT_FOUND")
    is_admin = user.telegram_user_id in parse_admin_telegram_ids()
    if family.owner_user_id != user.id and not is_admin:
        raise HTTPException(status_code=403, detail="PAYMENT_PROOF_FORBIDDEN")

    proof = db.scalar(
        select(FamilyPaymentProof).where(FamilyPaymentProof.family_id == family.id)
    )
    if proof is None:
        raise HTTPException(status_code=404, detail="PAYMENT_PROOF_NOT_FOUND")
    return proof
