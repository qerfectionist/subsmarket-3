from __future__ import annotations

from collections.abc import Iterator
from datetime import date, datetime, timedelta

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from subsmarket.catalog.models import FamilyService
from subsmarket.core.database import Base, utcnow
from subsmarket.families.models import (
    Family,
    FamilyAuditLog,
    FamilyMember,
    FamilyPayment,
    FamilyRequest,
    FamilyRequestRestriction,
)
from subsmarket.families.schemas import (
    FamilyCreate,
    FamilyPriceUpdate,
    FamilyVisibilityUpdate,
)
from subsmarket.families.service import (
    approve_join_request,
    cancel_join_request,
    confirm_access_received,
    confirm_payment_received,
    create_family,
    create_join_request,
    get_family_view,
    leave_family,
    mark_access_provided,
    reject_join_request,
    remove_member,
    report_payment_paid,
    to_family_out,
    update_family_price,
)
from subsmarket.identity.models import User
from subsmarket.models import import_models
from subsmarket.notifications.models import NotificationJob
from subsmarket.notifications.service import enqueue_notification


@pytest.fixture()
def db() -> Iterator[Session]:
    import_models()
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with SessionLocal() as session:
        yield session
    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture()
def subscription_service(db: Session) -> FamilyService:
    service = FamilyService(
        slug="youtube-premium",
        name="YouTube Premium",
        variant="Family",
        family_type="subscription",
        category="streaming",
        subcategory="video",
        max_members=6,
        supported_periods=["monthly", "yearly"],
        status="active",
        service_metadata={},
    )
    db.add(service)
    db.commit()
    db.refresh(service)
    return service


def make_user(db: Session, index: int) -> User:
    user = User(
        telegram_user_id=900000 + index,
        username=f"user_{index}",
        first_name=f"User {index}",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def make_family(
    db: Session,
    owner: User,
    service: FamilyService,
    *,
    max_members: int = 3,
    owner_rules: str | None = None,
) -> Family:
    family = create_family(
        db,
        owner,
        FamilyCreate(
            service_id=service.id,
            period="monthly",
            max_members=max_members,
            total_price_kzt=3800,
            payment_day=15,
            next_payment_date=date.today() + timedelta(days=30),
            description="Test family",
            owner_rules=owner_rules,
            payment_bank="kaspi",
            payment_phone=f"+7700{owner.telegram_user_id % 10_000_000:07d}",
        ),
    )
    return family


def make_active_member(
    db: Session,
    owner: User,
    candidate: User,
    family: Family,
) -> tuple[FamilyMember, FamilyPayment]:
    request = create_join_request(db, candidate, family.id)
    approve_join_request(db, owner, request.id)
    member = db.scalar(
        select(FamilyMember).where(
            FamilyMember.family_id == family.id,
            FamilyMember.user_id == candidate.id,
        )
    )
    assert member is not None
    mark_access_provided(db, owner, member.id)
    access_result = confirm_access_received(db, candidate, member.id)
    first_payment = db.get(FamilyPayment, access_result.payment.id)
    assert first_payment is not None
    report_payment_paid(db, candidate, first_payment.id)
    confirm_payment_received(db, owner, first_payment.id)
    db.refresh(member)
    return member, first_payment


def make_scheduled_payment(
    db: Session,
    family: Family,
    member: FamilyMember,
) -> FamilyPayment:
    payment = FamilyPayment(
        family_id=family.id,
        member_id=member.id,
        kind="regular",
        status="scheduled",
        amount_kzt=family.member_share_kzt,
        period=family.period,
        period_start=family.next_payment_date,
        period_end=family.next_payment_date + timedelta(days=30),
        due_at=utcnow() + timedelta(days=30),
    )
    db.add(payment)
    db.flush()
    enqueue_notification(
        db,
        recipient_user_id=member.user_id,
        event_type="regular_payment_reminder_3d_member",
        payload={
            "family_id": str(family.id),
            "member_id": str(member.id),
            "payment_id": str(payment.id),
            "message": "Upcoming payment",
        },
    )
    db.commit()
    db.refresh(payment)
    return payment


def test_member_removal_is_immediate_and_idempotent(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 110)
    candidate = make_user(db, 111)
    family = make_family(db, owner, subscription_service)
    request = create_join_request(db, candidate, family.id)
    approve_join_request(db, owner, request.id)
    member = db.scalar(
        select(FamilyMember).where(
            FamilyMember.family_id == family.id,
            FamilyMember.user_id == candidate.id,
        )
    )
    assert member is not None
    mark_access_provided(db, owner, member.id)

    removed_member = remove_member(
        db,
        owner,
        member.id,
        reason="no_response",
        idempotency_key="member-removal-test-key",
    )
    repeated_removal = remove_member(
        db,
        owner,
        member.id,
        reason="no_response",
        idempotency_key="member-removal-test-key",
    )

    db.refresh(family)
    assert removed_member.status == "removed"
    assert removed_member.removal_reason == "no_response"
    assert removed_member.removed_at is not None
    assert repeated_removal.id == removed_member.id
    assert family.active_members_count == 1
    audit_log = db.scalar(
        select(FamilyAuditLog).where(
            FamilyAuditLog.family_id == family.id,
            FamilyAuditLog.action == "family_member_removed_by_owner",
        )
    )
    assert audit_log is not None
    assert audit_log.details["reason"] == "no_response"


def test_member_removal_cancels_future_payments_immediately(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 112)
    candidate = make_user(db, 113)
    family = make_family(db, owner, subscription_service)
    member, _ = make_active_member(db, owner, candidate, family)
    scheduled_payment = make_scheduled_payment(db, family, member)
    remove_member(db, owner, member.id, reason="no_payment")

    db.refresh(member)
    db.refresh(family)
    db.refresh(scheduled_payment)
    assert member.status == "removed"
    assert member.removal_reason == "no_payment"
    assert family.active_members_count == 1
    assert scheduled_payment.status == "cancelled"
    assert scheduled_payment.cancel_reason == "member_removed"


def test_member_removal_rejects_unknown_reason(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 114)
    candidate = make_user(db, 115)
    family = make_family(db, owner, subscription_service)
    member, _ = make_active_member(db, owner, candidate, family)
    with pytest.raises(HTTPException) as exc:
        remove_member(db, owner, member.id, reason="invalid")

    assert exc.value.status_code == 422
    assert exc.value.detail == "INVALID_MEMBER_REMOVAL_REASON"


def test_owner_always_occupies_one_family_slot(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 120)
    candidate = make_user(db, 121)
    family = make_family(db, owner, subscription_service, max_members=2)

    assert family.active_members_count == 1
    assert to_family_out(family).free_slots == 1

    request = create_join_request(db, candidate, family.id)
    approve_join_request(db, owner, request.id)
    db.refresh(family)
    assert family.active_members_count == 2
    assert family.status == "full"

    member = db.scalar(
        select(FamilyMember).where(
            FamilyMember.family_id == family.id,
            FamilyMember.user_id == candidate.id,
        )
    )
    assert member is not None
    leave_family(db, candidate, member.id)
    db.refresh(family)
    assert family.active_members_count == 1
    assert family.status == "active"


def test_create_join_request_requires_telegram_username(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 301)
    candidate_no_user = User(
        telegram_user_id=930101,
        username="",
        first_name="NoUsername",
    )
    db.add(candidate_no_user)
    db.commit()
    db.refresh(candidate_no_user)

    family = make_family(db, owner, subscription_service)

    with pytest.raises(HTTPException) as exc:
        create_join_request(db, candidate_no_user, family.id)

    assert exc.value.status_code == 409
    assert exc.value.detail == "TELEGRAM_USERNAME_REQUIRED"


def test_get_family_view_can_request_respects_restrictions_and_limits(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 302)
    candidate = make_user(db, 303)
    family = make_family(db, owner, subscription_service)

    # Initial state: can_request is True
    assert get_family_view(db, candidate, family.id).can_request is True

    # 1. FamilyRequestRestriction
    restriction = FamilyRequestRestriction(
        family_id=family.id,
        user_id=candidate.id,
        reason="owner_declined",
    )
    db.add(restriction)
    db.commit()
    assert get_family_view(db, candidate, family.id).can_request is False

    db.delete(restriction)
    db.commit()
    assert get_family_view(db, candidate, family.id).can_request is True

    # 2. self_cancel_count >= 2
    for _ in range(2):
        req = FamilyRequest(
            family_id=family.id,
            user_id=candidate.id,
            status="cancelled",
            cancel_reason="user_cancelled",
            expires_at=utcnow() + timedelta(hours=2),
        )
        db.add(req)
    db.commit()
    assert get_family_view(db, candidate, family.id).can_request is False

    # Reset cancelled requests
    for req in db.scalars(
        select(FamilyRequest).where(
            FamilyRequest.family_id == family.id,
            FamilyRequest.user_id == candidate.id,
        )
    ).all():
        db.delete(req)
    db.commit()
    assert get_family_view(db, candidate, family.id).can_request is True

    # 3. _active_request_count_for_service >= 3
    other_owners = [make_user(db, 310 + i) for i in range(3)]
    other_families = [
        make_family(db, o, subscription_service) for o in other_owners
    ]
    for of in other_families:
        create_join_request(db, candidate, of.id)

    # Candidate now has 3 active requests for subscription_service
    assert get_family_view(db, candidate, family.id).can_request is False


def test_update_family_price_kz_timezone(
    db: Session, subscription_service: FamilyService
) -> None:
    from subsmarket.core.database import KAZAKHSTAN_TIMEZONE, kz_today

    owner = make_user(db, 304)
    family = make_family(db, owner, subscription_service)

    today_kz = kz_today()
    # Updated earlier in the same month in KZ timezone
    same_month_dt = datetime(
        today_kz.year, today_kz.month, 1, 12, 0, tzinfo=KAZAKHSTAN_TIMEZONE
    )
    family.price_updated_at = same_month_dt
    db.commit()

    with pytest.raises(HTTPException) as exc:
        update_family_price(
            db,
            owner,
            family.id,
            FamilyPriceUpdate(total_price_kzt=4500),
        )
    assert exc.value.status_code == 409
    assert exc.value.detail == "FAMILY_PRICE_ALREADY_UPDATED"

    # Updated in previous month
    prev_month = 12 if today_kz.month == 1 else today_kz.month - 1
    prev_year = today_kz.year - 1 if today_kz.month == 1 else today_kz.year
    prev_month_dt = datetime(
        prev_year, prev_month, 1, 12, 0, tzinfo=KAZAKHSTAN_TIMEZONE
    )
    family.price_updated_at = prev_month_dt
    db.commit()

    updated = update_family_price(
        db,
        owner,
        family.id,
        FamilyPriceUpdate(total_price_kzt=4500),
    )
    assert updated.total_price_kzt == 4500


def test_create_family_requires_telegram_username(
    db: Session, subscription_service: FamilyService
) -> None:
    owner_no_username = User(
        telegram_user_id=930999,
        username="",
        first_name="NoUserOwner",
    )
    db.add(owner_no_username)
    db.commit()

    with pytest.raises(HTTPException) as exc:
        create_family(
            db,
            owner_no_username,
            FamilyCreate(
                service_id=subscription_service.id,
                total_price_kzt=3000,
                max_members=3,
                payment_day=15,
                next_payment_date=date.today() + timedelta(days=30),
                payment_bank="kaspi",
                payment_phone="+7 777 111 2233",
            ),
        )
    assert exc.value.status_code == 409
    assert exc.value.detail == "TELEGRAM_USERNAME_REQUIRED"


def test_get_family_view_can_request_requires_telegram_username(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 350)
    family = make_family(db, owner, subscription_service)

    candidate_no_user = User(
        telegram_user_id=930998,
        username="",
        first_name="CandidateNoUser",
    )
    db.add(candidate_no_user)
    db.commit()

    view = get_family_view(db, candidate_no_user, family.id)
    assert view.can_request is False


def test_member_leave_and_remove_cancels_all_open_payments(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 351)
    candidate = make_user(db, 352)
    family = make_family(db, owner, subscription_service)

    req = create_join_request(db, candidate, family.id)
    approve_join_request(db, owner, req.id)
    member = db.scalar(
        select(FamilyMember).where(
            FamilyMember.family_id == family.id,
            FamilyMember.user_id == candidate.id,
        )
    )
    assert member is not None
    mark_access_provided(db, owner, member.id)
    access_result = confirm_access_received(db, candidate, member.id)
    first_payment = db.get(FamilyPayment, access_result.payment.id)
    assert first_payment is not None

    # First payment is in "due" status
    assert first_payment.status == "due"

    # Enqueue a pending notification for this payment
    job = NotificationJob(
        recipient_user_id=candidate.id,
        event_type="first_payment_due_member",
        payload={"payment_id": str(first_payment.id), "family_id": str(family.id)},
        status="pending",
    )
    db.add(job)
    db.commit()

    # Member leaves family
    leave_family(db, candidate, member.id)

    db.refresh(first_payment)
    db.refresh(job)
    assert first_payment.status == "cancelled"
    assert first_payment.cancel_reason == "member_left"
    assert job.status == "cancelled"


def test_cannot_create_family_with_past_date(
    db: Session, subscription_service: FamilyService
) -> None:
    with pytest.raises(ValidationError):
        FamilyCreate(
            service_id=subscription_service.id,
            period="monthly",
            max_members=3,
            total_price_kzt=3800,
            payment_day=15,
            next_payment_date=date.today() - timedelta(days=1),
            description="Past date family",
            payment_bank="kaspi",
            payment_phone="+77001234567",
        )


def test_cannot_approve_or_reject_expired_join_request(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 392)
    candidate = make_user(db, 393)
    family = make_family(db, owner, subscription_service)

    req = create_join_request(db, candidate, family.id)
    req.expires_at = utcnow() - timedelta(hours=1)
    db.flush()

    with pytest.raises(HTTPException) as exc:
        approve_join_request(db, owner, req.id)
    assert exc.value.status_code == 409
    assert exc.value.detail == "FAMILY_REQUEST_EXPIRED"

    with pytest.raises(HTTPException) as exc_reject:
        reject_join_request(db, owner, req.id)
    assert exc_reject.value.status_code == 409
    assert exc_reject.value.detail == "FAMILY_REQUEST_EXPIRED"

    with pytest.raises(HTTPException) as exc_cancel:
        cancel_join_request(db, candidate, req.id)
    assert exc_cancel.value.status_code == 409
    assert exc_cancel.value.detail == "FAMILY_REQUEST_EXPIRED"


def test_hidden_family_requires_active_invite(
    db: Session, subscription_service: FamilyService
) -> None:
    from subsmarket.families.creation import update_family_visibility
    from subsmarket.families.invites import create_family_invite, disable_family_invite

    owner = make_user(db, 394)
    outsider = make_user(db, 395)
    family = make_family(db, owner, subscription_service)

    update_family_visibility(
        db, owner, family.id, FamilyVisibilityUpdate(is_search_visible=False)
    )
    create_family_invite(db, owner, family.id)
    disable_family_invite(db, owner, family.id)

    with pytest.raises(HTTPException) as exc_view:
        get_family_view(db, outsider, family.id)
    assert exc_view.value.status_code == 404
    assert exc_view.value.detail == "FAMILY_NOT_FOUND"

    with pytest.raises(HTTPException) as exc_join:
        create_join_request(db, outsider, family.id)
    assert exc_join.value.status_code == 409
    assert exc_join.value.detail == "FAMILY_NOT_JOINABLE"
