from __future__ import annotations

from subsmarket.families.join_contact import read_join_contact
from subsmarket.families.models import (
    Family,
    FamilyAuditLog,
    FamilyMember,
    FamilyPayment,
    FamilyRequest,
)
from subsmarket.families.schemas import (
    FamilyAuditLogOut,
    FamilyMemberOut,
    FamilyOut,
    FamilyPaymentOut,
    FamilyRequestOut,
    OwnerFamilyRequestOut,
    PublicOwner,
    RequestUserOut,
)
from subsmarket.identity.avatars import default_avatar_name


def to_family_out(
    family: Family,
    *,
    include_owner_photo: bool = False,
) -> FamilyOut:
    return FamilyOut(
        id=family.id,
        service_id=family.service_id,
        family_type=family.family_type,
        service_slug=family.service.slug,
        service_name=family.service.name,
        service_variant=family.service.variant,
        plan_name=family.plan_name,
        full_speed_gb=family.full_speed_gb,
        owner=PublicOwner(
            avatar_name=family.owner.public_name
            or default_avatar_name(family.owner.id),
            first_name=family.owner.first_name,
            photo_url=(family.owner.photo_url if include_owner_photo else None),
        ),
        status=family.status,
        period=family.period,
        max_members=family.max_members,
        active_members_count=family.active_members_count,
        free_slots=family.max_members - family.active_members_count,
        total_price_kzt=family.total_price_kzt,
        member_share_kzt=family.member_share_kzt,
        rounding_delta_kzt=family.rounding_delta_kzt,
        payment_day=family.payment_day,
        next_payment_date=family.next_payment_date,
        description=family.description,
        owner_rules=family.owner_rules,
        availability_confirmed_at=family.availability_confirmed_at,
        availability_expires_at=family.availability_expires_at,
        is_search_visible=family.is_search_visible,
        closing_started_at=family.closing_started_at,
        closes_at=family.closes_at,
        payment_proof_verified_at=family.payment_proof_verified_at,
        payment_verified=family.payment_proof_verified_at is not None,
        price_updated_at=family.price_updated_at,
        created_at=family.created_at,
    )


def to_family_request_out(request: FamilyRequest) -> FamilyRequestOut:
    return FamilyRequestOut(
        id=request.id,
        family_id=request.family_id,
        family_type=request.family.family_type,
        service_name=request.family.service.name,
        service_variant=request.family.service.variant,
        plan_name=request.family.plan_name,
        owner_username=(
            request.family.owner.username if request.status == "approved" else None
        ),
        user_id=request.user_id,
        status=request.status,
        cancel_reason=request.cancel_reason,
        created_at=request.created_at,
        expires_at=request.expires_at,
        decided_at=request.decided_at,
        cancelled_at=request.cancelled_at,
        expired_at=request.expired_at,
        join_contact_kind=request.join_contact_kind,
        join_contact=read_join_contact(request.encrypted_join_contact),
        member_share_kzt=(
            getattr(request.family, "member_share_kzt", None)
            if getattr(request, "family", None)
            else None
        ),
        price_kzt=(
            getattr(request.family, "member_share_kzt", None)
            if getattr(request, "family", None)
            else None
        ),
    )


def to_owner_family_request_out(request: FamilyRequest) -> OwnerFamilyRequestOut:
    return OwnerFamilyRequestOut(
        **to_family_request_out(request).model_dump(),
        candidate=RequestUserOut(
            id=request.user.id,
            username=request.user.username,
            first_name=request.user.first_name,
            photo_url=request.user.photo_url,
            public_name=request.user.public_name
            or default_avatar_name(request.user.id),
        ),
    )


def to_member_out(member: FamilyMember) -> FamilyMemberOut:
    return FamilyMemberOut(
        id=member.id,
        family_id=member.family_id,
        user=RequestUserOut(
            id=member.user.id,
            username=member.user.username,
            first_name=member.user.first_name,
            photo_url=member.user.photo_url,
            public_name=member.user.public_name
            or default_avatar_name(member.user.id),
        ),
        role=member.role,
        status=member.status,
        joined_at=member.joined_at,
        access_provided_at=member.access_provided_at,
        access_confirmed_at=member.access_confirmed_at,
        removal_reason=member.removal_reason,
        left_at=member.left_at,
        removed_at=member.removed_at,
        cancelled_at=member.cancelled_at,
        closing_acknowledged_at=member.closing_acknowledged_at,
        join_contact_kind=member.join_contact_kind,
        join_contact=read_join_contact(member.encrypted_join_contact),
        access_issue_reported_at=member.access_issue_reported_at,
    )


def to_payment_out(payment: FamilyPayment) -> FamilyPaymentOut:
    return FamilyPaymentOut(
        id=payment.id,
        family_id=payment.family_id,
        member_id=payment.member_id,
        kind=payment.kind,
        status=payment.status,
        amount_kzt=payment.amount_kzt,
        period=payment.period,
        period_start=payment.period_start,
        period_end=payment.period_end,
        due_at=payment.due_at,
        requisites_opened_at=payment.requisites_opened_at,
        reported_paid_at=payment.reported_paid_at,
        confirmed_paid_at=payment.confirmed_paid_at,
        overdue_at=payment.overdue_at,
        cancelled_at=payment.cancelled_at,
        cancel_reason=payment.cancel_reason,
    )


def to_audit_log_out(log: FamilyAuditLog) -> FamilyAuditLogOut:
    return FamilyAuditLogOut(
        id=log.id,
        family_id=log.family_id,
        actor_user_id=log.actor_user_id,
        target_user_id=log.target_user_id,
        target_member_id=log.target_member_id,
        target_request_id=log.target_request_id,
        target_payment_id=log.target_payment_id,
        action=log.action,
        old_status=log.old_status,
        new_status=log.new_status,
        details=log.details,
        created_at=log.created_at,
    )
