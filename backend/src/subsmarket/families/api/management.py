from __future__ import annotations

import hmac
from uuid import UUID

from fastapi import BackgroundTasks, Depends, Header, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from subsmarket.core.config import settings
from subsmarket.core.database import get_db
from subsmarket.families.api.deps import get_current_user
from subsmarket.families.models import FamilyChat
from subsmarket.families.moderation import (
    get_family_payment_proof_for_viewer,
    moderate_yearly_family,
    notify_admins_for_yearly_family_background,
    parse_admin_telegram_ids,
    upload_payment_proof,
)
from subsmarket.families.schemas import (
    FamilyChatKindUpdate,
    FamilyChatOut,
    FamilyChatWhatsappUpdate,
    FamilyCloseCreate,
    FamilyCreate,
    FamilyCreateResult,
    FamilyDescriptionUpdate,
    FamilyInviteOut,
    FamilyMemberOut,
    FamilyModerationCreate,
    FamilyOut,
    FamilyPaymentDayUpdate,
    FamilyPaymentRequisiteUpdate,
    FamilyPriceUpdate,
    FamilyVisibilityUpdate,
    PaymentProofOut,
    PaymentProofUploadCreate,
    PaymentRequisiteOut,
    PendingFamilyChatOut,
)
from subsmarket.families.service import (
    acknowledge_family_closing,
    change_family_chat_kind,
    close_family,
    confirm_family_availability,
    connect_whatsapp_chat,
    create_family,
    create_family_invite,
    create_or_reuse_pending_telegram_chat,
    disable_family_invite,
    family_chat_out,
    get_family_invite,
    get_pending_telegram_chat,
    pending_family_chat_out,
    rotate_family_invite,
    to_family_out,
    to_member_out,
    update_family_description,
    update_family_payment_day,
    update_family_payment_requisite,
    update_family_price,
    update_family_visibility,
)
from subsmarket.identity.telegram import parse_telegram_user


def post_family(
    payload: FamilyCreate,
    background_tasks: BackgroundTasks,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    dev_pro_mode: str | None = Header(default=None, alias="X-Dev-Pro-Mode"),
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyCreateResult:
    bypass_owner_limit = bool(
        settings.is_development
        and settings.dev_auth_enabled
        and dev_pro_mode == "1"
    )
    family = create_family(
        db,
        user,
        payload,
        idempotency_key=idempotency_key,
        bypass_owner_limit=bypass_owner_limit,
        notify_admins=False,
    )
    if family.period == "yearly" and payload.payment_proof_id is not None:
        background_tasks.add_task(notify_admins_for_yearly_family_background, family.id)
    invite = get_family_invite(db, user, family.id)
    chat = db.scalar(select(FamilyChat).where(FamilyChat.family_id == family.id))
    return FamilyCreateResult(
        family=to_family_out(family, include_owner_photo=True),
        invite=FamilyInviteOut.model_validate(invite) if invite else None,
        chat=family_chat_out(chat, is_owner=True, is_member=True),
    )


def post_pending_family_chat(
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> PendingFamilyChatOut:
    pending = create_or_reuse_pending_telegram_chat(db, user)
    return pending_family_chat_out(pending)


def get_pending_family_chat_status(
    token: str,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> PendingFamilyChatOut:
    pending = get_pending_telegram_chat(db, user, token)
    return pending_family_chat_out(pending)


def patch_family_description(
    family_id: UUID,
    payload: FamilyDescriptionUpdate,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyOut:
    return to_family_out(
        update_family_description(db, user, family_id, payload),
        include_owner_photo=True,
    )


def patch_family_price(
    family_id: UUID,
    payload: FamilyPriceUpdate,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyOut:
    return to_family_out(
        update_family_price(db, user, family_id, payload),
        include_owner_photo=True,
    )


def patch_family_payment_day(
    family_id: UUID,
    payload: FamilyPaymentDayUpdate,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyOut:
    return to_family_out(
        update_family_payment_day(db, user, family_id, payload),
        include_owner_photo=True,
    )


def patch_family_visibility(
    family_id: UUID,
    payload: FamilyVisibilityUpdate,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyOut:
    return to_family_out(
        update_family_visibility(db, user, family_id, payload),
        include_owner_photo=True,
    )


def patch_family_payment_requisite(
    family_id: UUID,
    payload: FamilyPaymentRequisiteUpdate,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> PaymentRequisiteOut:
    return update_family_payment_requisite(db, user, family_id, payload)


def post_family_availability_confirmed(
    family_id: UUID,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyOut:
    return to_family_out(
        confirm_family_availability(db, user, family_id),
        include_owner_photo=True,
    )


def get_owner_family_invite(
    family_id: UUID,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyInviteOut | None:
    invite = get_family_invite(db, user, family_id)
    return FamilyInviteOut.model_validate(invite) if invite else None


def post_owner_family_invite(
    family_id: UUID,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyInviteOut:
    return FamilyInviteOut.model_validate(create_family_invite(db, user, family_id))


def post_owner_family_invite_rotation(
    family_id: UUID,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyInviteOut:
    return FamilyInviteOut.model_validate(rotate_family_invite(db, user, family_id))


def post_owner_family_invite_disabled(
    family_id: UUID,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> Response:
    disable_family_invite(db, user, family_id)
    return Response(status_code=204)


def post_family_close(
    family_id: UUID,
    payload: FamilyCloseCreate,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyOut:
    return to_family_out(
        close_family(
            db,
            user,
            family_id,
            closes_on=payload.closes_on,
            idempotency_key=idempotency_key,
        ),
        include_owner_photo=True,
    )


def post_family_closing_acknowledged(
    family_id: UUID,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyMemberOut:
    member = acknowledge_family_closing(db, user, family_id)
    return to_member_out(member)


def post_family_chat_kind(
    family_id: UUID,
    payload: FamilyChatKindUpdate,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyChatOut:
    chat = change_family_chat_kind(db, user, family_id, payload.kind)
    result = family_chat_out(chat, is_owner=True, is_member=True)
    if result is None:
        raise RuntimeError("Family chat was not saved")
    return result


def post_family_chat_whatsapp(
    family_id: UUID,
    payload: FamilyChatWhatsappUpdate,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> FamilyChatOut:
    chat = connect_whatsapp_chat(db, user, family_id, payload.url)
    result = family_chat_out(chat, is_owner=True, is_member=True)
    if result is None:
        raise RuntimeError("Family chat was not saved")
    return result


def post_payment_proof(
    payload: PaymentProofUploadCreate,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> PaymentProofOut:
    proof = upload_payment_proof(
        db,
        user,
        content_base64=payload.content_base64,
        content_type=payload.content_type,
    )
    return PaymentProofOut.model_validate(proof)


def get_family_payment_proof(
    family_id: UUID,
    db: Session = Depends(get_db, scope="function"),
    user=Depends(get_current_user),
) -> Response:
    proof = get_family_payment_proof_for_viewer(db, user, family_id)
    return Response(content=proof.file_data, media_type=proof.content_type)


def _require_moderator_telegram_id(
    request: Request,
    x_internal_job_token: str | None = Header(default=None),
    x_telegram_init_data: str | None = Header(default=None),
    x_dev_telegram_user_id: int | None = Header(default=None),
    x_dev_telegram_username: str | None = Header(default=None),
    x_dev_telegram_first_name: str | None = Header(default=None),
) -> int | None:
    if (
        settings.internal_job_token
        and x_internal_job_token
        and hmac.compare_digest(x_internal_job_token, settings.internal_job_token)
    ):
        return None
    tg_user = parse_telegram_user(
        request=request,
        x_telegram_init_data=x_telegram_init_data,
        x_dev_telegram_user_id=x_dev_telegram_user_id,
        x_dev_telegram_username=x_dev_telegram_username,
        x_dev_telegram_first_name=x_dev_telegram_first_name,
    )
    if tg_user.telegram_user_id not in parse_admin_telegram_ids():
        raise HTTPException(status_code=403, detail="MODERATION_FORBIDDEN")
    return tg_user.telegram_user_id


def post_family_moderation(
    family_id: UUID,
    payload: FamilyModerationCreate,
    moderator_telegram_id: int | None = Depends(_require_moderator_telegram_id),
    db: Session = Depends(get_db, scope="function"),
) -> FamilyOut:
    family = moderate_yearly_family(
        db,
        family_id,
        decision=payload.decision,
        moderator_telegram_id=moderator_telegram_id,
        reason=payload.reason,
    )
    return to_family_out(family, include_owner_photo=True)
