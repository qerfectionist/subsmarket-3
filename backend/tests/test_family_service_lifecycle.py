from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, date, datetime, time, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from subsmarket.catalog.models import FamilyService
from subsmarket.core.database import Base, utcnow
from subsmarket.families.models import (
    Family,
    FamilyAuditLog,
    FamilyMember,
    FamilyPayment,
    FamilyRequestRestriction,
)
from subsmarket.families.schemas import (
    FamilyCreate,
)
from subsmarket.families.service import (
    approve_join_request,
    cancel_member_before_access,
    close_family,
    confirm_access_received,
    confirm_payment_received,
    create_family,
    create_join_request,
    leave_family,
    mark_access_provided,
    mark_payment_not_received,
    remind_access_confirmation,
    remove_member,
    report_payment_paid,
)
from subsmarket.identity.models import User
from subsmarket.jobs.service import (
    create_regular_payments,
    send_access_confirmation_reminders,
    send_owner_payment_confirmation_reminders,
)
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


def test_closing_family_blocks_new_access_and_first_payment(
    db: Session,
    subscription_service: FamilyService,
) -> None:
    owner = make_user(db, 170)
    first_candidate = make_user(db, 171)
    second_candidate = make_user(db, 172)
    family = make_family(db, owner, subscription_service)
    first_request = create_join_request(db, first_candidate, family.id)
    second_request = create_join_request(db, second_candidate, family.id)
    approve_join_request(db, owner, first_request.id)
    approve_join_request(db, owner, second_request.id)
    members = list(
        db.scalars(
            select(FamilyMember).where(
                FamilyMember.family_id == family.id,
                FamilyMember.role == "member",
            )
        ).all()
    )
    first_member = next(
        member for member in members if member.user_id == first_candidate.id
    )
    second_member = next(
        member for member in members if member.user_id == second_candidate.id
    )
    mark_access_provided(db, owner, first_member.id)
    close_family(db, owner, family.id, closes_on=family.next_payment_date)

    with pytest.raises(HTTPException) as provide_exc:
        mark_access_provided(db, owner, second_member.id)
    with pytest.raises(HTTPException) as confirm_exc:
        confirm_access_received(db, first_candidate, first_member.id)
    with pytest.raises(HTTPException) as remind_exc:
        remind_access_confirmation(db, owner, first_member.id)

    assert provide_exc.value.detail == "FAMILY_NOT_MUTABLE"
    assert confirm_exc.value.detail == "FAMILY_NOT_MUTABLE"
    assert remind_exc.value.detail == "FAMILY_NOT_MUTABLE"
    assert (
        db.scalar(
            select(FamilyPayment).where(FamilyPayment.member_id == first_member.id)
        )
        is None
    )


def test_payment_not_received_preserves_overdue_status(
    db: Session,
    subscription_service: FamilyService,
) -> None:
    owner = make_user(db, 173)
    candidate = make_user(db, 174)
    family = make_family(db, owner, subscription_service)
    member, payment = make_active_member(db, owner, candidate, family)
    payment.status = "overdue"
    payment.overdue_at = utcnow()
    member.status = "payment_due"
    db.commit()
    report_payment_paid(db, candidate, payment.id)

    updated = mark_payment_not_received(db, owner, payment.id)

    assert updated.status == "overdue"
    assert updated.reported_paid_at is None


def test_owner_can_remind_member_to_confirm_access(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 72)
    candidate = make_user(db, 73)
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

    reminded_member = remind_access_confirmation(db, owner, member.id)

    notification = db.scalar(
        select(NotificationJob).where(
            NotificationJob.recipient_user_id == candidate.id,
            NotificationJob.event_type == "family_access_confirmation_reminder_member",
        )
    )
    audit = db.scalar(
        select(FamilyAuditLog).where(
            FamilyAuditLog.family_id == family.id,
            FamilyAuditLog.action == "family_access_confirmation_reminded",
        )
    )
    assert reminded_member.status == "awaiting_confirmation"
    assert notification is not None
    assert notification.payload["member_id"] == str(member.id)
    assert audit is not None

    with pytest.raises(HTTPException) as exc:
        remind_access_confirmation(db, owner, member.id)

    assert exc.value.status_code == 429
    assert exc.value.detail == "ACCESS_REMINDER_COOLDOWN"


def test_access_confirmation_reminder_after_day_does_not_remove_member(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 74)
    candidate = make_user(db, 75)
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
    member.access_provided_at = utcnow() - timedelta(hours=25)
    db.commit()

    first_notification_count = send_access_confirmation_reminders(db)
    second_notification_count = send_access_confirmation_reminders(db)

    db.refresh(member)
    db.refresh(family)
    event_types = set(
        db.scalars(
            select(NotificationJob.event_type).where(
                NotificationJob.event_type.in_(
                    {
                        "access_confirmation_overdue_member",
                        "access_confirmation_overdue_owner",
                    }
                )
            )
        ).all()
    )
    assert first_notification_count == 2
    assert second_notification_count == 0
    assert member.status == "awaiting_confirmation"
    assert family.active_members_count == 2
    assert event_types == {
        "access_confirmation_overdue_member",
        "access_confirmation_overdue_owner",
    }


def test_owner_payment_confirmation_reminders_follow_schedule_and_stop(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 76)
    candidate = make_user(db, 77)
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
    access_result = confirm_access_received(db, candidate, member.id)
    payment = db.get(FamilyPayment, access_result.payment.id)
    assert payment is not None
    report_payment_paid(db, candidate, payment.id)

    expected_events = [
        (11, "payment_confirmation_reminder_10m_owner"),
        (21, "payment_confirmation_reminder_20m_owner"),
        (41, "payment_confirmation_reminder_40m_owner"),
    ]
    for minutes, event_type in expected_events:
        payment.reported_paid_at = utcnow() - timedelta(minutes=minutes)
        db.commit()

        assert send_owner_payment_confirmation_reminders(db) == 1
        assert send_owner_payment_confirmation_reminders(db) == 0
        assert (
            db.scalar(
                select(NotificationJob).where(
                    NotificationJob.recipient_user_id == owner.id,
                    NotificationJob.event_type == event_type,
                )
            )
            is not None
        )

    payment.reported_paid_at = utcnow() - timedelta(hours=25)
    db.commit()
    assert send_owner_payment_confirmation_reminders(db) == 1
    assert send_owner_payment_confirmation_reminders(db) == 0
    assert (
        db.scalar(
            select(NotificationJob).where(
                NotificationJob.recipient_user_id == owner.id,
                NotificationJob.event_type
                == "payment_confirmation_daily_reminder_owner",
            )
        )
        is not None
    )

    confirm_payment_received(db, owner, payment.id)

    assert send_owner_payment_confirmation_reminders(db) == 0


def test_owner_payment_confirmation_reminders_sends_only_latest_when_delayed(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 176)
    candidate = make_user(db, 177)
    family = make_family(db, owner, subscription_service)
    member, first_payment = make_active_member(db, owner, candidate, family)
    first_payment.status = "payment_reported"
    first_payment.reported_paid_at = utcnow() - timedelta(minutes=45)
    member.status = "payment_due"
    db.commit()

    assert send_owner_payment_confirmation_reminders(db) == 1
    assert (
        db.scalar(
            select(NotificationJob).where(
                NotificationJob.recipient_user_id == owner.id,
                NotificationJob.event_type == "payment_confirmation_reminder_40m_owner",
            )
        )
        is not None
    )
    assert send_owner_payment_confirmation_reminders(db) == 0


def test_regular_payment_job_advances_owner_only_family_calendar(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 178)
    family = make_family(db, owner, subscription_service)
    family.next_payment_date = date.today() + timedelta(days=3)
    db.commit()
    period_start = family.next_payment_date

    assert create_regular_payments(db) == 0

    db.flush()
    db.refresh(family)
    assert family.next_payment_date > period_start
    assert (
        db.scalar(select(FamilyPayment).where(FamilyPayment.family_id == family.id))
        is None
    )


def test_owner_cannot_leave_family_like_member(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 80)
    family = make_family(db, owner, subscription_service)
    owner_member = db.scalar(
        select(FamilyMember).where(
            FamilyMember.family_id == family.id,
            FamilyMember.user_id == owner.id,
        )
    )
    assert owner_member is not None

    with pytest.raises(HTTPException) as exc:
        leave_family(db, owner, owner_member.id)

    assert exc.value.status_code == 400
    assert exc.value.detail == "OWNER_MUST_CLOSE_FAMILY"


def test_member_leave_frees_family_slot(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 90)
    candidate = make_user(db, 91)
    family = make_family(db, owner, subscription_service, max_members=2)
    request = create_join_request(db, candidate, family.id)
    approve_join_request(db, owner, request.id)
    member = db.scalar(
        select(FamilyMember).where(
            FamilyMember.family_id == family.id,
            FamilyMember.user_id == candidate.id,
        )
    )
    assert member is not None
    db.refresh(family)
    assert family.status == "full"
    assert family.active_members_count == 2

    leave_family(db, candidate, member.id)

    db.refresh(family)
    assert family.status == "active"
    assert family.active_members_count == 1


def test_cancel_member_before_access_is_blocked_for_closing_family(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 190)
    candidate = make_user(db, 191)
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
    assert member.status == "awaiting_access"
    close_family(db, owner, family.id, closes_on=family.next_payment_date)

    with pytest.raises(HTTPException) as exc:
        cancel_member_before_access(db, candidate, member.id)

    assert exc.value.status_code == 409
    assert exc.value.detail == "FAMILY_NOT_MUTABLE"
    db.refresh(member)
    assert member.status == "awaiting_access"


def test_member_leave_cancels_future_payment_and_pending_reminder(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 92)
    candidate = make_user(db, 93)
    family = make_family(db, owner, subscription_service)
    member, _ = make_active_member(db, owner, candidate, family)
    scheduled_payment = make_scheduled_payment(db, family, member)

    leave_family(db, candidate, member.id)

    db.refresh(scheduled_payment)
    reminder = db.scalar(
        select(NotificationJob).where(
            NotificationJob.event_type == "regular_payment_reminder_3d_member",
            NotificationJob.recipient_user_id == candidate.id,
        )
    )
    assert scheduled_payment.status == "cancelled"
    assert scheduled_payment.cancel_reason == "member_left"
    assert scheduled_payment.cancelled_at is not None
    assert reminder is not None
    assert reminder.status == "cancelled"


def test_family_close_uses_owner_selected_date(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 100)
    family = make_family(db, owner, subscription_service)
    closes_on = date.today() + timedelta(days=10)

    closing_family = close_family(
        db,
        owner,
        family.id,
        closes_on=closes_on,
        idempotency_key="family-close-test-key",
    )
    repeated_closing = close_family(
        db,
        owner,
        family.id,
        closes_on=closes_on,
        idempotency_key="family-close-test-key",
    )

    assert closing_family.status == "closing"
    assert repeated_closing.id == closing_family.id
    assert repeated_closing.closes_at == closing_family.closes_at
    assert closing_family.closing_started_at is not None
    assert closing_family.closes_at is not None
    expected_closes_at = datetime.combine(
        closes_on,
        time.max,
        tzinfo=timezone(timedelta(hours=5)),
    ).astimezone(UTC)
    assert closing_family.closes_at.replace(tzinfo=UTC) == expected_closes_at


def test_family_close_rejects_past_date(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 196)
    family = make_family(db, owner, subscription_service)

    with pytest.raises(HTTPException) as exc:
        close_family(
            db,
            owner,
            family.id,
            closes_on=date.today() - timedelta(days=1),
        )

    assert exc.value.status_code == 422
    assert exc.value.detail == "FAMILY_CLOSE_DATE_IN_PAST"


def test_family_closing_cancels_future_payments(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 101)
    candidate = make_user(db, 102)
    family = make_family(db, owner, subscription_service)
    member, _ = make_active_member(db, owner, candidate, family)
    scheduled_payment = make_scheduled_payment(db, family, member)

    close_family(db, owner, family.id, closes_on=family.next_payment_date)

    db.refresh(scheduled_payment)
    assert scheduled_payment.status == "cancelled"
    assert scheduled_payment.cancel_reason == "family_closing"


def test_family_closing_cancels_pending_requests_without_restriction(
    db: Session,
    subscription_service: FamilyService,
) -> None:
    owner = make_user(db, 192)
    candidate = make_user(db, 193)
    family = make_family(db, owner, subscription_service)
    request = create_join_request(db, candidate, family.id)

    close_family(db, owner, family.id, closes_on=family.next_payment_date)

    db.refresh(request)
    restriction = db.get(
        FamilyRequestRestriction,
        {"family_id": family.id, "user_id": candidate.id},
    )
    notification = db.scalar(
        select(NotificationJob).where(
            NotificationJob.recipient_user_id == candidate.id,
            NotificationJob.event_type == "family_request_cancelled_family_closing",
        )
    )
    assert request.status == "cancelled"
    assert request.cancel_reason == "family_closing"
    assert restriction is None
    assert notification is not None


def test_family_closing_blocks_new_member_removal(
    db: Session,
    subscription_service: FamilyService,
) -> None:
    owner = make_user(db, 194)
    candidate = make_user(db, 195)
    family = make_family(db, owner, subscription_service)
    member, _ = make_active_member(db, owner, candidate, family)
    close_family(db, owner, family.id, closes_on=family.next_payment_date)

    with pytest.raises(HTTPException) as exc:
        remove_member(db, owner, member.id, reason="other")

    assert exc.value.detail == "FAMILY_NOT_MUTABLE"
