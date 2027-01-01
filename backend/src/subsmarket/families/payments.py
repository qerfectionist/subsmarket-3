from __future__ import annotations

from datetime import timedelta
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from subsmarket.core.database import kz_today, utcnow
from subsmarket.core.idempotency import claim_idempotency, complete_idempotency
from subsmarket.families._internal import (
    ACTIVE_MEMBER_STATUSES,
    _get_owned_family_for_update,
    _get_payment_for_update,
    ensure_payment_phone_not_farmed,
    normalize_payment_phone,
)
from subsmarket.families.audit import record_family_audit_event
from subsmarket.families.calendar import add_payment_period
from subsmarket.families.crypto import (
    compute_payment_phone_hmac,
    decrypt_payment_requisite,
    encrypt_payment_requisite,
)
from subsmarket.families.models import (
    Family,
    FamilyMember,
    FamilyPayment,
    FamilyPaymentRequisite,
)
from subsmarket.families.queries import to_member_out, to_payment_out
from subsmarket.families.schemas import (
    AccessConfirmationResult,
    FamilyPaymentRequisiteUpdate,
    PaymentConfirmationResult,
    PaymentRequisiteOut,
)
from subsmarket.identity.models import User
from subsmarket.notifications.models import NotificationJob
from subsmarket.notifications.service import enqueue_notification


def confirm_access_received(
    db: Session,
    user: User,
    member_id: UUID,
    *,
    idempotency_key: str | None = None,
) -> AccessConfirmationResult:
    claim = claim_idempotency(
        db,
        user_id=user.id,
        operation="family_member.confirm_access",
        idempotency_key=idempotency_key,
        payload={"member_id": str(member_id)},
        resource_type="family_payment",
    )
    if claim.is_replay:
        replayed_payment = db.get(FamilyPayment, claim.resource_id)
        if replayed_payment is None:
            raise RuntimeError("Idempotent family payment was not found")
        return _access_confirmation_result(db, replayed_payment)

    member = db.scalar(
        select(FamilyMember).where(FamilyMember.id == member_id).with_for_update()
    )
    if member is None:
        raise HTTPException(status_code=404, detail="FAMILY_MEMBER_NOT_FOUND")
    if member.user_id != user.id:
        raise HTTPException(status_code=403, detail="ONLY_MEMBER_CAN_CONFIRM_ACCESS")
    if member.status != "awaiting_confirmation":
        raise HTTPException(status_code=409, detail="MEMBER_NOT_AWAITING_CONFIRMATION")

    family = db.scalar(
        select(Family).where(Family.id == member.family_id).with_for_update()
    )
    if family is None:
        raise HTTPException(status_code=404, detail="FAMILY_NOT_FOUND")
    if family.status not in {"active", "full"}:
        raise HTTPException(status_code=409, detail="FAMILY_NOT_MUTABLE")
    requisite = db.scalar(
        select(FamilyPaymentRequisite).where(
            FamilyPaymentRequisite.family_id == family.id
        )
    )
    if requisite is None:
        raise HTTPException(status_code=500, detail="PAYMENT_REQUISITE_NOT_FOUND")

    now = utcnow()
    today = kz_today()
    period_end = family.next_payment_date
    if period_end <= today:
        period_end = add_payment_period(today, family.period)

    old_member_status = member.status
    member.status = "payment_due"
    member.access_confirmed_at = now
    member.access_issue_reported_at = None
    payment = FamilyPayment(
        family_id=family.id,
        member_id=member.id,
        kind="first",
        status="due",
        amount_kzt=family.member_share_kzt,
        period=family.period,
        period_start=today,
        period_end=period_end,
        due_at=now + timedelta(minutes=30),
        requisites_opened_at=now,
    )
    db.add(payment)
    db.flush()
    record_family_audit_event(
        db,
        family_id=family.id,
        action="family_access_confirmed",
        actor_user_id=user.id,
        target_user_id=member.user_id,
        target_member_id=member.id,
        target_payment_id=payment.id,
        old_status=old_member_status,
        new_status=member.status,
        details={
            "access_confirmed_at": member.access_confirmed_at.isoformat(),
            "payment_kind": payment.kind,
            "payment_status": payment.status,
            "amount_kzt": payment.amount_kzt,
            "period_start": payment.period_start.isoformat(),
            "period_end": payment.period_end.isoformat(),
        },
    )
    enqueue_notification(
        db,
        recipient_user_id=family.owner_user_id,
        event_type="family_access_confirmed_owner",
        payload={
            "family_id": str(family.id),
            "member_id": str(member.id),
            "payment_id": str(payment.id),
            "message": (
                f"{user.first_name} подтвердил доступ. Теперь ожидается первый платеж."
            ),
        },
    )
    complete_idempotency(
        claim,
        resource_type="family_payment",
        resource_id=payment.id,
    )
    db.flush()
    db.refresh(member)
    db.refresh(payment)

    return _access_confirmation_result(db, payment)


def _access_confirmation_result(
    db: Session,
    payment: FamilyPayment,
) -> AccessConfirmationResult:
    member = db.get(FamilyMember, payment.member_id)
    if member is None:
        raise RuntimeError("Family member for access confirmation was not found")
    requisite = db.scalar(
        select(FamilyPaymentRequisite).where(
            FamilyPaymentRequisite.family_id == payment.family_id
        )
    )
    if requisite is None:
        raise RuntimeError("Payment requisite for access confirmation was not found")
    member.user = db.get(User, member.user_id)
    return AccessConfirmationResult(
        member=to_member_out(member),
        payment=to_payment_out(payment),
        payment_requisite=PaymentRequisiteOut(
            bank=requisite.bank,
            phone=decrypt_payment_requisite(requisite.encrypted_phone),
            recipient_name=_recipient_name(requisite),
        ),
    )


def get_open_payment_requisite(
    db: Session, user: User, member_id: UUID
) -> PaymentRequisiteOut:
    member = db.scalar(select(FamilyMember).where(FamilyMember.id == member_id))
    if member is None:
        raise HTTPException(status_code=404, detail="FAMILY_MEMBER_NOT_FOUND")
    family = db.get(Family, member.family_id)
    if family is None:
        raise HTTPException(status_code=404, detail="FAMILY_NOT_FOUND")

    can_view = family.owner_user_id == user.id or (
        member.user_id == user.id
        and member.status in ACTIVE_MEMBER_STATUSES
        and family.status != "closed"
    )
    if not can_view:
        raise HTTPException(status_code=403, detail="PAYMENT_REQUISITE_FORBIDDEN")
    if member.role != "owner" and member.access_confirmed_at is None:
        raise HTTPException(status_code=409, detail="ACCESS_NOT_CONFIRMED")

    requisite = db.scalar(
        select(FamilyPaymentRequisite).where(
            FamilyPaymentRequisite.family_id == family.id
        )
    )
    if requisite is None:
        raise HTTPException(status_code=500, detail="PAYMENT_REQUISITE_NOT_FOUND")
    return PaymentRequisiteOut(
        bank=requisite.bank,
        phone=decrypt_payment_requisite(requisite.encrypted_phone),
        recipient_name=_recipient_name(requisite),
    )


def _recipient_name(requisite: FamilyPaymentRequisite) -> str | None:
    if not requisite.encrypted_recipient_name:
        return None
    return decrypt_payment_requisite(requisite.encrypted_recipient_name)


def update_family_payment_requisite(
    db: Session,
    user: User,
    family_id: UUID,
    data: FamilyPaymentRequisiteUpdate,
) -> PaymentRequisiteOut:
    family = _get_owned_family_for_update(db, user, family_id)
    if family.status not in {"active", "full"}:
        raise HTTPException(status_code=409, detail="FAMILY_NOT_MUTABLE")
    requisite = db.scalar(
        select(FamilyPaymentRequisite).where(
            FamilyPaymentRequisite.family_id == family.id
        )
    )
    if requisite is None:
        raise HTTPException(status_code=500, detail="PAYMENT_REQUISITE_NOT_FOUND")
    payment_phone = normalize_payment_phone(data.phone)
    phone_hmac = compute_payment_phone_hmac(payment_phone)
    ensure_payment_phone_not_farmed(
        db, user.id, phone_hmac, payment_phone=payment_phone
    )
    if data.bank is not None:
        requisite.bank = data.bank
    requisite.encrypted_phone = encrypt_payment_requisite(payment_phone)
    requisite.phone_hmac = phone_hmac
    if data.recipient_name is not None:
        cleaned = " ".join(data.recipient_name.split())
        requisite.encrypted_recipient_name = (
            encrypt_payment_requisite(cleaned) if cleaned else None
        )
    record_family_audit_event(
        db,
        family_id=family.id,
        action="family_payment_requisite_updated",
        actor_user_id=user.id,
        details={"bank": requisite.bank},
    )
    db.flush()
    return PaymentRequisiteOut(
        bank=requisite.bank,
        phone=decrypt_payment_requisite(requisite.encrypted_phone),
        recipient_name=_recipient_name(requisite),
    )


def report_payment_paid(
    db: Session,
    user: User,
    payment_id: UUID,
    *,
    idempotency_key: str | None = None,
) -> FamilyPayment:
    claim = claim_idempotency(
        db,
        user_id=user.id,
        operation="family_payment.report_paid",
        idempotency_key=idempotency_key,
        payload={"payment_id": str(payment_id)},
        resource_type="family_payment",
    )
    if claim.is_replay:
        replayed_payment = db.get(FamilyPayment, claim.resource_id)
        if replayed_payment is None:
            raise RuntimeError("Idempotent family payment was not found")
        return replayed_payment

    payment = _get_payment_for_update(db, payment_id)
    member = db.get(FamilyMember, payment.member_id)
    if member is None:
        raise HTTPException(status_code=404, detail="FAMILY_MEMBER_NOT_FOUND")
    if member.user_id != user.id:
        raise HTTPException(status_code=403, detail="ONLY_MEMBER_CAN_REPORT_PAYMENT")
    if payment.status not in {"due", "overdue"}:
        raise HTTPException(status_code=409, detail="PAYMENT_NOT_REPORTABLE")

    family = db.get(Family, payment.family_id)
    if family is None:
        raise HTTPException(status_code=404, detail="FAMILY_NOT_FOUND")

    old_status = payment.status
    cancel_pending_payment_notifications(db, payment)
    payment.status = "payment_reported"
    payment.reported_paid_at = utcnow()
    record_family_audit_event(
        db,
        family_id=family.id,
        action="family_payment_reported",
        actor_user_id=user.id,
        target_user_id=member.user_id,
        target_member_id=member.id,
        target_payment_id=payment.id,
        old_status=old_status,
        new_status=payment.status,
        details={
            "payment_kind": payment.kind,
            "amount_kzt": payment.amount_kzt,
            "reported_paid_at": payment.reported_paid_at.isoformat(),
        },
    )
    enqueue_notification(
        db,
        recipient_user_id=family.owner_user_id,
        event_type="family_payment_reported_owner",
        payload={
            "family_id": str(payment.family_id),
            "member_id": str(member.id),
            "payment_id": str(payment.id),
            "message": (
                f"{user.first_name} отметил оплату. Проверьте перевод и подтвердите."
            ),
        },
    )
    complete_idempotency(
        claim,
        resource_type="family_payment",
        resource_id=payment.id,
    )
    db.flush()
    db.refresh(payment)
    return payment


def cancel_payment_report(db: Session, user: User, payment_id: UUID) -> FamilyPayment:
    payment = _get_payment_for_update(db, payment_id)
    member = db.get(FamilyMember, payment.member_id)
    if member is None:
        raise HTTPException(status_code=404, detail="FAMILY_MEMBER_NOT_FOUND")
    if member.user_id != user.id:
        raise HTTPException(status_code=403, detail="ONLY_MEMBER_CAN_CANCEL_REPORT")
    if payment.status != "payment_reported":
        raise HTTPException(status_code=409, detail="PAYMENT_REPORT_NOT_ACTIVE")

    family = db.get(Family, payment.family_id)
    if family is None:
        raise HTTPException(status_code=404, detail="FAMILY_NOT_FOUND")

    old_status = payment.status
    cancel_pending_payment_notifications(db, payment)
    payment.status = "overdue" if payment.overdue_at is not None else "due"
    payment.reported_paid_at = None
    record_family_audit_event(
        db,
        family_id=family.id,
        action="family_payment_report_cancelled",
        actor_user_id=user.id,
        target_user_id=member.user_id,
        target_member_id=member.id,
        target_payment_id=payment.id,
        old_status=old_status,
        new_status=payment.status,
        details={"payment_kind": payment.kind},
    )
    enqueue_notification(
        db,
        recipient_user_id=family.owner_user_id,
        event_type="family_payment_report_cancelled_owner",
        payload={
            "family_id": str(payment.family_id),
            "member_id": str(member.id),
            "payment_id": str(payment.id),
            "message": f"{user.first_name} отменил отметку оплаты.",
        },
    )
    db.flush()
    db.refresh(payment)
    return payment


def confirm_payment_received(
    db: Session,
    user: User,
    payment_id: UUID,
    *,
    idempotency_key: str | None = None,
) -> PaymentConfirmationResult:
    claim = claim_idempotency(
        db,
        user_id=user.id,
        operation="family_payment.confirm_received",
        idempotency_key=idempotency_key,
        payload={"payment_id": str(payment_id)},
        resource_type="family_payment",
    )
    if claim.is_replay:
        replayed_payment = db.get(FamilyPayment, claim.resource_id)
        if replayed_payment is None:
            raise RuntimeError("Idempotent family payment was not found")
        return _payment_confirmation_result(db, replayed_payment)

    payment = _get_payment_for_update(db, payment_id)
    member = db.scalar(
        select(FamilyMember)
        .where(FamilyMember.id == payment.member_id)
        .with_for_update()
    )
    if member is None:
        raise HTTPException(status_code=404, detail="FAMILY_MEMBER_NOT_FOUND")
    family = db.get(Family, payment.family_id)
    if family is None:
        raise HTTPException(status_code=404, detail="FAMILY_NOT_FOUND")
    if family.owner_user_id != user.id:
        raise HTTPException(status_code=403, detail="ONLY_OWNER_CAN_CONFIRM_PAYMENT")
    if payment.status != "payment_reported":
        raise HTTPException(status_code=409, detail="PAYMENT_NOT_REPORTED")

    old_payment_status = payment.status
    old_member_status = member.status
    cancel_pending_payment_notifications(db, payment)
    payment.status = "paid"
    payment.confirmed_paid_at = utcnow()
    if member.status == "payment_due" and not _has_other_open_payment(
        db, member.id, exclude_payment_id=payment.id
    ):
        member.status = "active"
    record_family_audit_event(
        db,
        family_id=family.id,
        action="family_payment_confirmed",
        actor_user_id=user.id,
        target_user_id=member.user_id,
        target_member_id=member.id,
        target_payment_id=payment.id,
        old_status=old_payment_status,
        new_status=payment.status,
        details={
            "payment_kind": payment.kind,
            "amount_kzt": payment.amount_kzt,
            "confirmed_paid_at": payment.confirmed_paid_at.isoformat(),
            "old_member_status": old_member_status,
            "new_member_status": member.status,
        },
    )
    enqueue_notification(
        db,
        recipient_user_id=member.user_id,
        event_type="family_payment_confirmed_member",
        payload={
            "family_id": str(payment.family_id),
            "member_id": str(member.id),
            "payment_id": str(payment.id),
            "message": "Владелец подтвердил оплату.",
        },
    )
    complete_idempotency(
        claim,
        resource_type="family_payment",
        resource_id=payment.id,
    )
    db.flush()
    db.refresh(payment)
    db.refresh(member)
    return _payment_confirmation_result(db, payment)


def _payment_confirmation_result(
    db: Session,
    payment: FamilyPayment,
) -> PaymentConfirmationResult:
    member = db.get(FamilyMember, payment.member_id)
    if member is None:
        raise RuntimeError("Family member for payment confirmation was not found")
    member.user = db.get(User, member.user_id)
    return PaymentConfirmationResult(
        member=to_member_out(member), payment=to_payment_out(payment)
    )


def mark_payment_not_received(
    db: Session, user: User, payment_id: UUID
) -> FamilyPayment:
    payment = _get_payment_for_update(db, payment_id)
    family = db.get(Family, payment.family_id)
    if family is None:
        raise HTTPException(status_code=404, detail="FAMILY_NOT_FOUND")
    if family.owner_user_id != user.id:
        raise HTTPException(status_code=403, detail="ONLY_OWNER_CAN_MARK_NOT_RECEIVED")
    if payment.status != "payment_reported":
        raise HTTPException(status_code=409, detail="PAYMENT_NOT_REPORTED")
    member = db.get(FamilyMember, payment.member_id)
    if member is None:
        raise HTTPException(status_code=404, detail="FAMILY_MEMBER_NOT_FOUND")

    old_status = payment.status
    cancel_pending_payment_notifications(db, payment)
    payment.status = "overdue" if payment.overdue_at is not None else "due"
    payment.reported_paid_at = None
    record_family_audit_event(
        db,
        family_id=family.id,
        action="family_payment_not_received",
        actor_user_id=user.id,
        target_user_id=member.user_id,
        target_member_id=member.id,
        target_payment_id=payment.id,
        old_status=old_status,
        new_status=payment.status,
        details={"payment_kind": payment.kind},
    )
    enqueue_notification(
        db,
        recipient_user_id=member.user_id,
        event_type="family_payment_not_received_member",
        payload={
            "family_id": str(payment.family_id),
            "member_id": str(member.id),
            "payment_id": str(payment.id),
            "message": (
                "Владелец отметил, что оплату не получил. "
                "Проверьте перевод и свяжитесь с владельцем."
            ),
        },
    )
    db.flush()
    db.refresh(payment)
    return payment


def _has_other_open_payment(
    db: Session, member_id: UUID, *, exclude_payment_id: UUID
) -> bool:
    payment = db.scalar(
        select(FamilyPayment.id)
        .where(FamilyPayment.member_id == member_id)
        .where(FamilyPayment.id != exclude_payment_id)
        .where(FamilyPayment.status.in_({"due", "overdue", "payment_reported"}))
    )
    return payment is not None


def cancel_pending_payment_notifications(db: Session, payment: FamilyPayment) -> int:
    family = db.get(Family, payment.family_id)
    member = db.get(FamilyMember, payment.member_id)
    if family is None or member is None:
        return 0

    payment_id_str = str(payment.id)
    jobs = list(
        db.scalars(
            select(NotificationJob)
            .where(NotificationJob.status == "pending")
            .where(
                NotificationJob.recipient_user_id.in_(
                    {family.owner_user_id, member.user_id}
                )
            )
            .where(NotificationJob.payload["payment_id"].as_string() == payment_id_str)
        ).all()
    )
    for job in jobs:
        job.status = "cancelled"
    return len(jobs)


def cancel_scheduled_payments(
    db: Session,
    *,
    family_id: UUID,
    reason: str,
    actor_user_id: UUID | None = None,
    member_id: UUID | None = None,
    include_open: bool = False,
) -> int:
    target_statuses = (
        {"scheduled", "due", "overdue", "payment_reported"}
        if include_open or reason in {"member_left", "member_removed", "family_closed"}
        else {"scheduled"}
    )
    stmt = (
        select(FamilyPayment)
        .where(FamilyPayment.family_id == family_id)
        .where(FamilyPayment.status.in_(target_statuses))
    )
    if member_id is not None:
        stmt = stmt.where(FamilyPayment.member_id == member_id)

    payments = list(db.scalars(stmt).all())
    now = utcnow()
    for payment in payments:
        old_status = payment.status
        payment.status = "cancelled"
        payment.cancelled_at = now
        payment.cancel_reason = reason
        cancel_pending_payment_notifications(db, payment)
        member = db.get(FamilyMember, payment.member_id)
        record_family_audit_event(
            db,
            family_id=family_id,
            action="family_payment_cancelled",
            actor_user_id=actor_user_id,
            target_user_id=member.user_id if member else None,
            target_member_id=payment.member_id,
            target_payment_id=payment.id,
            old_status=old_status,
            new_status=payment.status,
            details={
                "reason": reason,
                "cancelled_at": payment.cancelled_at.isoformat(),
            },
        )
    return len(payments)
