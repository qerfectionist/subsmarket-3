from __future__ import annotations

from datetime import UTC
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from subsmarket.catalog.models import FamilyService
from subsmarket.core.config import settings
from subsmarket.core.content_guard import validate_no_offplatform_contacts
from subsmarket.core.database import KAZAKHSTAN_TIMEZONE, kz_today, utcnow
from subsmarket.core.idempotency import claim_idempotency, complete_idempotency
from subsmarket.families._internal import (
    ACTIVE_OWNER_FAMILY_STATUSES,
    ALLOWED_PERIODS,
    FAMILY_AVAILABILITY_TTL,
    OPEN_RECRUITING_FAMILY_STATUSES,
    _enqueue_family_members_notification,
    _get_owned_family_for_update,
    calculate_member_share,
    ensure_payment_phone_not_farmed,
    normalize_payment_phone,
)
from subsmarket.families.audit import record_family_audit_event
from subsmarket.families.chat import (
    claim_pending_telegram_chat,
    create_family_chat,
    normalize_whatsapp_link,
)
from subsmarket.families.crypto import (
    compute_payment_phone_hmac,
    encrypt_payment_requisite,
)
from subsmarket.families.invites import create_initial_family_invite
from subsmarket.families.models import (
    Family,
    FamilyMember,
    FamilyPaymentRequisite,
)
from subsmarket.families.moderation import (
    attach_payment_proof_to_family,
    notify_admins_for_yearly_family,
)
from subsmarket.families.queries import get_family_by_id
from subsmarket.families.schemas import (
    FamilyCreate,
    FamilyDescriptionUpdate,
    FamilyPaymentDayUpdate,
    FamilyPriceUpdate,
    FamilyVisibilityUpdate,
)
from subsmarket.identity.models import User


def create_family(
    db: Session,
    user: User,
    data: FamilyCreate,
    *,
    idempotency_key: str | None = None,
    bypass_owner_limit: bool = False,
    notify_admins: bool = True,
) -> Family:
    if not user.username:
        raise HTTPException(status_code=409, detail="TELEGRAM_USERNAME_REQUIRED")

    user_id = user.id
    claim = claim_idempotency(
        db,
        user_id=user_id,
        operation="family.create",
        idempotency_key=idempotency_key,
        payload=data.model_dump(mode="json"),
        resource_type="family",
    )
    if claim.is_replay:
        family = get_family_by_id(db, claim.resource_id)
        if family is None:
            raise RuntimeError("Idempotent family was not found")
        return family

    service = db.get(FamilyService, data.service_id)
    if service is None or service.status != "active":
        raise HTTPException(status_code=404, detail="FAMILY_SERVICE_NOT_FOUND")
    if (
        data.period not in ALLOWED_PERIODS
        or data.period not in service.supported_periods
    ):
        raise HTTPException(status_code=400, detail="UNSUPPORTED_FAMILY_PERIOD")
    if data.max_members > service.max_members:
        raise HTTPException(status_code=400, detail="MAX_MEMBERS_EXCEEDS_SERVICE_LIMIT")

    plan_name = " ".join(data.plan_name.split()) if data.plan_name else None
    if service.family_type == "tariff" and not plan_name:
        raise HTTPException(status_code=400, detail="TARIFF_PLAN_NAME_REQUIRED")
    if service.family_type != "tariff" and plan_name:
        raise HTTPException(status_code=400, detail="PLAN_NAME_ONLY_FOR_TARIFF")
    if service.family_type != "tariff" and data.full_speed_gb is not None:
        raise HTTPException(status_code=400, detail="FULL_SPEED_ONLY_FOR_TARIFF")
    if data.period == "yearly" and not user.is_trusted_organizer:
        raise HTTPException(status_code=403, detail="TRUSTED_ORGANIZER_REQUIRED")
    if data.period == "yearly" and data.payment_proof_id is None:
        raise HTTPException(status_code=400, detail="YEARLY_PAYMENT_PROOF_REQUIRED")
    if data.period != "yearly" and data.payment_proof_id is not None:
        raise HTTPException(
            status_code=400, detail="PAYMENT_PROOF_ONLY_FOR_YEARLY_FAMILY"
        )

    validate_no_offplatform_contacts(data.description)
    validate_no_offplatform_contacts(data.owner_rules)
    payment_phone = normalize_payment_phone(data.payment_phone)
    phone_hmac = compute_payment_phone_hmac(payment_phone)
    normalized_whatsapp_url = (
        normalize_whatsapp_link(data.whatsapp_chat_url)
        if data.chat_kind == "whatsapp"
        and data.whatsapp_chat_url
        and data.whatsapp_chat_url.strip()
        else None
    )
    member_share, rounding_delta = calculate_member_share(
        data.total_price_kzt, data.max_members
    )

    locked_user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    if locked_user is None:
        raise RuntimeError("Family owner disappeared during creation")

    if not bypass_owner_limit:
        is_pro = locked_user.has_active_pro
        max_total = (
            settings.owner_pro_total_family_limit
            if is_pro
            else settings.owner_free_total_family_limit
        )
        max_open = (
            settings.owner_pro_open_family_limit
            if is_pro
            else settings.owner_free_open_family_limit
        )
        active_owned_count = (
            db.scalar(
                select(func.count(Family.id))
                .where(Family.owner_user_id == user_id)
                .where(Family.status.in_(ACTIVE_OWNER_FAMILY_STATUSES))
            )
            or 0
        )
        if active_owned_count >= max_total:
            raise HTTPException(
                status_code=409, detail="OWNER_ACTIVE_FAMILY_LIMIT_REACHED"
            )
        if data.is_search_visible:
            open_recruiting_count = (
                db.scalar(
                    select(func.count(Family.id))
                    .where(Family.owner_user_id == user_id)
                    .where(Family.status.in_(OPEN_RECRUITING_FAMILY_STATUSES))
                    .where(Family.is_search_visible.is_(True))
                )
                or 0
            )
            if open_recruiting_count >= max_open:
                raise HTTPException(
                    status_code=409, detail="OWNER_OPEN_RECRUITMENT_LIMIT_REACHED"
                )
        ensure_payment_phone_not_farmed(
            db, user_id, phone_hmac, payment_phone=payment_phone
        )

    now = utcnow()
    payment_day = (
        data.next_payment_date.day if data.period == "yearly" else data.payment_day
    )
    initial_status = "pending_review" if data.period == "yearly" else "active"
    family = Family(
        service_id=service.id,
        owner_user_id=user_id,
        family_type=service.family_type,
        plan_name=plan_name,
        full_speed_gb=data.full_speed_gb,
        status=initial_status,
        period=data.period,
        max_members=data.max_members,
        active_members_count=1,
        total_price_kzt=data.total_price_kzt,
        member_share_kzt=member_share,
        rounding_delta_kzt=rounding_delta,
        payment_day=payment_day,
        next_payment_date=data.next_payment_date,
        description=data.description,
        owner_rules=data.owner_rules,
        is_search_visible=data.is_search_visible,
        availability_confirmed_at=now,
        availability_expires_at=now + FAMILY_AVAILABILITY_TTL,
    )
    db.add(family)
    db.flush()

    attached_proof = None
    if data.period == "yearly" and data.payment_proof_id is not None:
        attached_proof = attach_payment_proof_to_family(
            db, user, family, data.payment_proof_id
        )

    db.add(
        FamilyPaymentRequisite(
            family_id=family.id,
            bank=data.payment_bank,
            encrypted_phone=encrypt_payment_requisite(payment_phone),
            phone_hmac=phone_hmac,
            encrypted_recipient_name=(
                encrypt_payment_requisite(data.payment_recipient_name)
                if data.payment_recipient_name
                else None
            ),
        )
    )
    if data.chat_kind == "telegram" and data.telegram_chat_token:
        claim_pending_telegram_chat(db, family, user, data.telegram_chat_token.strip())
    elif data.chat_kind is not None:
        create_family_chat(
            db,
            family,
            data.chat_kind,
            whatsapp_url=normalized_whatsapp_url,
        )
    owner_member = FamilyMember(
        family_id=family.id,
        user_id=user_id,
        role="owner",
        status="active",
    )
    db.add(owner_member)
    db.flush()
    create_initial_family_invite(db, family.id, user_id)
    record_family_audit_event(
        db,
        family_id=family.id,
        action="family_created",
        actor_user_id=user_id,
        target_user_id=user_id,
        target_member_id=owner_member.id,
        new_status=family.status,
        details={
            "family_type": family.family_type,
            "service_id": str(family.service_id),
            "plan_name": family.plan_name,
            "period": family.period,
            "max_members": family.max_members,
            "total_price_kzt": family.total_price_kzt,
            "member_share_kzt": family.member_share_kzt,
            "payment_day": family.payment_day,
            "next_payment_date": family.next_payment_date.isoformat(),
        },
    )
    complete_idempotency(
        claim,
        resource_type="family",
        resource_id=family.id,
    )
    db.flush()

    loaded = get_family_by_id(db, family.id)
    if loaded is None:
        raise RuntimeError("Created family was not found")
    if attached_proof is not None and notify_admins:
        notify_admins_for_yearly_family(db, loaded, attached_proof)
    return loaded


def update_family_description(
    db: Session, user: User, family_id: UUID, data: FamilyDescriptionUpdate
) -> Family:
    validate_no_offplatform_contacts(data.description)
    family = _get_owned_family_for_update(db, user, family_id)
    if family.status not in {"active", "full", "closing"}:
        raise HTTPException(status_code=409, detail="FAMILY_NOT_EDITABLE")
    old_description = family.description
    family.description = data.description
    record_family_audit_event(
        db,
        family_id=family.id,
        action="family_description_updated",
        actor_user_id=user.id,
        details={
            "old_description": old_description,
            "new_description": family.description,
        },
    )
    db.flush()
    loaded = get_family_by_id(db, family.id)
    if loaded is None:
        raise RuntimeError("Updated family was not found")
    return loaded


def update_family_price(
    db: Session, user: User, family_id: UUID, data: FamilyPriceUpdate
) -> Family:
    family = _get_owned_family_for_update(db, user, family_id)
    if family.status not in {"active", "full"}:
        raise HTTPException(status_code=409, detail="FAMILY_PRICE_NOT_EDITABLE")

    now = utcnow()
    today_kz = kz_today()
    if family.price_updated_at:
        dt = family.price_updated_at
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)
        price_updated_kz = dt.astimezone(KAZAKHSTAN_TIMEZONE).date()
        if (
            price_updated_kz.year == today_kz.year
            and price_updated_kz.month == today_kz.month
        ):
            raise HTTPException(status_code=409, detail="FAMILY_PRICE_ALREADY_UPDATED")

    old_total_price = family.total_price_kzt
    old_member_share = family.member_share_kzt
    member_share, rounding_delta = calculate_member_share(
        data.total_price_kzt, family.max_members
    )
    family.total_price_kzt = data.total_price_kzt
    family.member_share_kzt = member_share
    family.rounding_delta_kzt = rounding_delta
    family.price_updated_at = now
    record_family_audit_event(
        db,
        family_id=family.id,
        action="family_price_updated",
        actor_user_id=user.id,
        details={
            "old_total_price_kzt": old_total_price,
            "new_total_price_kzt": family.total_price_kzt,
            "old_member_share_kzt": old_member_share,
            "new_member_share_kzt": family.member_share_kzt,
            "rounding_delta_kzt": family.rounding_delta_kzt,
        },
    )
    _enqueue_family_members_notification(
        db,
        family,
        event_type="family_price_changed",
        message=(
            "Стоимость семьи изменилась. Новая сумма будет применяться "
            "к будущим платежам."
        ),
    )
    db.flush()
    loaded = get_family_by_id(db, family.id)
    if loaded is None:
        raise RuntimeError("Updated family was not found")
    return loaded


def update_family_payment_day(
    db: Session, user: User, family_id: UUID, data: FamilyPaymentDayUpdate
) -> Family:
    family = _get_owned_family_for_update(db, user, family_id)
    if family.period == "yearly":
        raise HTTPException(status_code=409, detail="YEARLY_PAYMENT_DAY_LOCKED")
    if family.has_been_full or family.active_members_count > 1:
        raise HTTPException(status_code=409, detail="FAMILY_PAYMENT_DAY_LOCKED")
    if family.status not in {"active", "full"}:
        raise HTTPException(status_code=409, detail="FAMILY_PAYMENT_DAY_NOT_EDITABLE")
    old_payment_day = family.payment_day
    old_next_payment_date = family.next_payment_date
    family.payment_day = data.payment_day
    family.next_payment_date = data.next_payment_date
    record_family_audit_event(
        db,
        family_id=family.id,
        action="family_payment_day_updated",
        actor_user_id=user.id,
        details={
            "old_payment_day": old_payment_day,
            "new_payment_day": family.payment_day,
            "old_next_payment_date": old_next_payment_date.isoformat(),
            "new_next_payment_date": family.next_payment_date.isoformat(),
        },
    )
    db.flush()
    loaded = get_family_by_id(db, family.id)
    if loaded is None:
        raise RuntimeError("Updated family was not found")
    return loaded


def update_family_visibility(
    db: Session,
    user: User,
    family_id: UUID,
    data: FamilyVisibilityUpdate,
) -> Family:
    family = _get_owned_family_for_update(db, user, family_id)
    if family.status not in {"active", "full"}:
        raise HTTPException(status_code=409, detail="FAMILY_VISIBILITY_NOT_EDITABLE")
    if (
        data.is_search_visible
        and not family.is_search_visible
        and family.status in OPEN_RECRUITING_FAMILY_STATUSES
        and not user.has_active_pro
    ):
        total_active = (
            db.scalar(
                select(func.count(Family.id))
                .where(Family.owner_user_id == user.id)
                .where(Family.status.in_(ACTIVE_OWNER_FAMILY_STATUSES))
            )
            or 0
        )
        if total_active > settings.owner_free_total_family_limit:
            raise HTTPException(
                status_code=409, detail="FAMILY_RECRUITMENT_REQUIRES_PRO"
            )
        other_visible_open = (
            db.scalar(
                select(func.count(Family.id))
                .where(Family.owner_user_id == user.id)
                .where(Family.id != family.id)
                .where(Family.status.in_(OPEN_RECRUITING_FAMILY_STATUSES))
                .where(Family.is_search_visible.is_(True))
            )
            or 0
        )
        if other_visible_open >= settings.owner_free_open_family_limit:
            raise HTTPException(
                status_code=409, detail="OWNER_OPEN_RECRUITMENT_LIMIT_REACHED"
            )
    old_visibility = family.is_search_visible
    family.is_search_visible = data.is_search_visible
    record_family_audit_event(
        db,
        family_id=family.id,
        action="family_search_visibility_updated",
        actor_user_id=user.id,
        details={
            "old_is_search_visible": old_visibility,
            "new_is_search_visible": family.is_search_visible,
        },
    )
    db.flush()
    loaded = get_family_by_id(db, family.id)
    if loaded is None:
        raise RuntimeError("Updated family was not found")
    return loaded


def confirm_family_availability(
    db: Session,
    user: User,
    family_id: UUID,
) -> Family:
    family = _get_owned_family_for_update(db, user, family_id)
    if family.status not in {"active", "full"}:
        raise HTTPException(status_code=409, detail="FAMILY_AVAILABILITY_NOT_EDITABLE")

    now = utcnow()
    old_confirmed_at = family.availability_confirmed_at
    old_expires_at = family.availability_expires_at
    family.availability_confirmed_at = now
    family.availability_expires_at = now + FAMILY_AVAILABILITY_TTL
    record_family_audit_event(
        db,
        family_id=family.id,
        action="family_availability_confirmed",
        actor_user_id=user.id,
        details={
            "old_availability_confirmed_at": (
                old_confirmed_at.isoformat() if old_confirmed_at else None
            ),
            "new_availability_confirmed_at": (
                family.availability_confirmed_at.isoformat()
            ),
            "old_availability_expires_at": (
                old_expires_at.isoformat() if old_expires_at else None
            ),
            "new_availability_expires_at": family.availability_expires_at.isoformat(),
            "ttl_days": FAMILY_AVAILABILITY_TTL.days,
        },
    )
    db.flush()
    loaded = get_family_by_id(db, family.id)
    if loaded is None:
        raise RuntimeError("Updated family was not found")
    return loaded
