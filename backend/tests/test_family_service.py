from __future__ import annotations

from collections.abc import Iterator
from datetime import date, timedelta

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
    FamilyRequest,
    FamilyRequestRestriction,
)
from subsmarket.families.schemas import (
    FamilyCreate,
    FamilyPaymentDayUpdate,
    FamilyPriceUpdate,
)
from subsmarket.families.service import (
    approve_join_request,
    calculate_member_share,
    cancel_join_request,
    confirm_access_received,
    confirm_family_availability,
    confirm_payment_received,
    create_family,
    create_join_request,
    get_family_owner_metric,
    get_family_view,
    get_open_payment_requisite,
    list_family_member_payments,
    list_family_members,
    list_member_payments,
    list_my_families,
    list_my_join_requests,
    list_my_payments,
    list_my_payments_page,
    list_owner_family_requests,
    list_searchable_families,
    mark_access_provided,
    normalize_payment_phone,
    reject_join_request,
    report_payment_paid,
    to_family_out,
    to_family_request_out,
    update_family_payment_day,
    update_family_price,
)
from subsmarket.identity.models import User
from subsmarket.models import import_models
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


def test_my_payments_cursor_follows_due_date_order(
    db: Session,
    subscription_service: FamilyService,
) -> None:
    owner = make_user(db, 301)
    candidate = make_user(db, 302)
    family = make_family(db, owner, subscription_service)
    member = FamilyMember(
        family_id=family.id,
        user_id=candidate.id,
        role="member",
        status="active",
    )
    db.add(member)
    db.flush()
    base = utcnow()
    payments: list[FamilyPayment] = []
    for index, days_until_due in enumerate((30, 20, 10)):
        payment = FamilyPayment(
            family_id=family.id,
            member_id=member.id,
            kind="regular",
            status="scheduled",
            amount_kzt=family.member_share_kzt,
            period=family.period,
            period_start=date.today() + timedelta(days=days_until_due),
            period_end=date.today() + timedelta(days=days_until_due + 30),
            due_at=base + timedelta(days=days_until_due),
            created_at=base + timedelta(minutes=index),
        )
        payments.append(payment)
        db.add(payment)
    db.commit()

    first_page, first_cursor = list_my_payments_page(db, candidate, limit=1)
    second_page, second_cursor = list_my_payments_page(
        db,
        candidate,
        limit=1,
        cursor=first_cursor,
    )
    third_page, third_cursor = list_my_payments_page(
        db,
        candidate,
        limit=1,
        cursor=second_cursor,
    )

    assert [payment.id for payment in first_page] == [payments[0].id]
    assert [payment.id for payment in second_page] == [payments[1].id]
    assert [payment.id for payment in third_page] == [payments[2].id]
    assert third_cursor is None


def test_price_share_is_rounded_to_nearest_50_kzt() -> None:
    share, delta = calculate_member_share(total_price_kzt=3800, max_members=6)

    assert share == 650
    assert delta == 100


def test_payment_phone_rejects_card_like_values() -> None:
    with pytest.raises(HTTPException) as exc:
        normalize_payment_phone("4400 4300 1200 9999")

    assert exc.value.status_code == 400
    assert exc.value.detail == "PAYMENT_PHONE_ONLY_NO_CARD_OR_IBAN"


def test_payment_phone_rejects_plus_eight_number() -> None:
    with pytest.raises(HTTPException) as exc:
        normalize_payment_phone("+87001234567")

    assert exc.value.status_code == 400
    assert exc.value.detail == "INVALID_PAYMENT_PHONE"


def test_rejected_request_blocks_same_family(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 1)
    candidate = make_user(db, 2)
    family = make_family(db, owner, subscription_service)
    request = create_join_request(db, candidate, family.id)

    reject_join_request(db, owner, request.id)

    restriction = db.get(
        FamilyRequestRestriction,
        {"family_id": family.id, "user_id": candidate.id},
    )
    assert restriction is not None
    assert restriction.reason == "rejected"

    with pytest.raises(HTTPException) as exc:
        create_join_request(db, candidate, family.id)

    assert exc.value.status_code == 409
    assert exc.value.detail == "FAMILY_REQUEST_FORBIDDEN"


def test_family_list_helpers_apply_server_side_limits(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 220)
    first_candidate = make_user(db, 221)
    second_candidate = make_user(db, 222)
    family = make_family(db, owner, subscription_service)
    first_request = create_join_request(db, first_candidate, family.id)
    second_request = create_join_request(db, second_candidate, family.id)

    assert list_my_join_requests(db, first_candidate, limit=1) == [first_request]
    assert list_my_join_requests(db, first_candidate, limit=1, offset=1) == []
    assert list_owner_family_requests(db, owner, family.id, limit=1) == [first_request]
    assert list_owner_family_requests(db, owner, family.id, limit=1, offset=1) == [
        second_request
    ]

    approve_join_request(db, owner, first_request.id)
    approve_join_request(db, owner, second_request.id)

    assert len(list_family_members(db, owner, family.id, limit=2)) == 2
    assert len(list_family_members(db, owner, family.id, limit=2, offset=2)) == 1


def test_member_and_family_payment_lists_apply_limits(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 223)
    first_candidate = make_user(db, 224)
    second_candidate = make_user(db, 225)
    family = make_family(db, owner, subscription_service)
    first_member, _ = make_active_member(db, owner, first_candidate, family)
    second_member, _ = make_active_member(db, owner, second_candidate, family)
    for index in range(3):
        family.next_payment_date = date.today() + timedelta(days=30 + index * 30)
        db.flush()
        make_scheduled_payment(db, family, first_member)
        make_scheduled_payment(db, family, second_member)

    assert len(list_member_payments(db, owner, first_member.id, limit=2)) == 2
    assert len(list_member_payments(db, owner, first_member.id, limit=2, offset=2)) == 2
    assert len(list_my_payments(db, first_candidate, limit=2, offset=2)) == 2

    family_payments = list_family_member_payments(
        db,
        owner,
        family.id,
        limit_per_member=2,
    )
    payments_by_member_id = {
        member_id: payments for member_id, payments in family_payments
    }

    assert len(payments_by_member_id[first_member.id]) == 2
    assert len(payments_by_member_id[second_member.id]) == 2
    assert (
        list_family_member_payments(
            db,
            owner,
            family.id,
            limit_per_member=2,
            member_limit=1,
            member_offset=1,
        )[0][0]
        == first_member.id
    )


def test_my_families_limits_embedded_payments_per_family(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 226)
    candidate = make_user(db, 227)
    family = make_family(db, owner, subscription_service)
    member, _ = make_active_member(db, owner, candidate, family)
    for index in range(5):
        family.next_payment_date = date.today() + timedelta(days=30 + index * 30)
        db.flush()
        make_scheduled_payment(db, family, member)

    families = list_my_families(
        db,
        candidate,
        limit=1,
        payment_limit_per_family=2,
    )

    assert len(families) == 1
    assert families[0].membership.id == member.id
    assert len(families[0].payments) == 2


def test_search_hides_own_pending_member_and_restricted_families(
    db: Session, subscription_service: FamilyService
) -> None:
    candidate = make_user(db, 5)
    own_family = make_family(db, candidate, subscription_service)
    pending_family = make_family(db, make_user(db, 6), subscription_service)
    member_owner = make_user(db, 7)
    member_family = make_family(db, member_owner, subscription_service)
    rejected_owner = make_user(db, 8)
    rejected_family = make_family(db, rejected_owner, subscription_service)
    visible_family = make_family(db, make_user(db, 9), subscription_service)
    second_visible_family = make_family(db, make_user(db, 10), subscription_service)

    create_join_request(db, candidate, pending_family.id)
    member_request = create_join_request(db, candidate, member_family.id)
    approve_join_request(db, member_owner, member_request.id)
    rejected_request = create_join_request(db, candidate, rejected_family.id)
    reject_join_request(db, rejected_owner, rejected_request.id)

    family_ids = {family.id for family in list_searchable_families(db, candidate)}

    assert visible_family.id in family_ids
    assert second_visible_family.id in family_ids
    assert own_family.id not in family_ids
    assert pending_family.id not in family_ids
    assert member_family.id not in family_ids
    assert rejected_family.id not in family_ids

    first_page = list_searchable_families(db, candidate, limit=1, offset=0)
    second_page = list_searchable_families(db, candidate, limit=1, offset=1)
    assert len(first_page) == 1
    assert len(second_page) == 1
    assert first_page[0].id != second_page[0].id


def test_owner_can_confirm_family_availability(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 11)
    family = make_family(db, owner, subscription_service)
    original_confirmed_at = family.availability_confirmed_at

    updated = confirm_family_availability(db, owner, family.id)

    assert updated.availability_confirmed_at is not None
    assert updated.availability_expires_at is not None
    assert updated.availability_confirmed_at >= original_confirmed_at
    assert updated.availability_expires_at - updated.availability_confirmed_at == (
        timedelta(days=3)
    )
    audit_log = db.scalar(
        select(FamilyAuditLog).where(
            FamilyAuditLog.family_id == family.id,
            FamilyAuditLog.action == "family_availability_confirmed",
        )
    )
    assert audit_log is not None


def test_search_prioritizes_recently_confirmed_families(
    db: Session, subscription_service: FamilyService
) -> None:
    candidate = make_user(db, 12)
    stale_owner = make_user(db, 121)
    fresh_owner = make_user(db, 122)
    stale_family = make_family(db, stale_owner, subscription_service)
    fresh_family = make_family(db, fresh_owner, subscription_service)
    stale_family.availability_confirmed_at = utcnow() - timedelta(days=10)
    stale_family.availability_expires_at = utcnow() - timedelta(days=7)
    db.commit()

    confirm_family_availability(db, fresh_owner, fresh_family.id)

    families = list_searchable_families(db, candidate, limit=2)

    assert [family.id for family in families] == [fresh_family.id, stale_family.id]


def test_owner_username_is_visible_after_request_acceptance(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 13)
    candidate = make_user(db, 14)
    family = make_family(db, owner, subscription_service)

    assert get_family_view(db, candidate, family.id).owner_username is None

    request = create_join_request(db, candidate, family.id)

    assert get_family_view(db, candidate, family.id).owner_username is None

    approve_join_request(db, owner, request.id)

    assert get_family_view(db, candidate, family.id).owner_username == owner.username


def test_owner_photo_is_hidden_from_public_family_response(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 15)
    owner.photo_url = "https://example.com/owner.jpg"
    family = make_family(db, owner, subscription_service)

    public_response = to_family_out(family)
    owner_response = get_family_view(db, owner, family.id).family

    assert public_response.owner.photo_url is None
    assert owner_response.owner.photo_url == owner.photo_url


def test_family_request_response_contains_family_summary(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 3)
    candidate = make_user(db, 4)
    family = make_family(db, owner, subscription_service)
    request = create_join_request(db, candidate, family.id)

    response = to_family_request_out(request)

    assert response.family_type == "subscription"
    assert response.service_name == "YouTube Premium"
    assert response.service_variant == "Family"


def test_family_full_auto_cancels_other_pending_requests_without_restriction(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 10)
    accepted_candidate = make_user(db, 11)
    waiting_candidate = make_user(db, 12)
    family = make_family(db, owner, subscription_service, max_members=2)
    accepted_request = create_join_request(db, accepted_candidate, family.id)
    waiting_request = create_join_request(db, waiting_candidate, family.id)

    approve_join_request(db, owner, accepted_request.id)

    db.refresh(family)
    cancelled_request = db.get(FamilyRequest, waiting_request.id)
    restriction = db.get(
        FamilyRequestRestriction,
        {"family_id": family.id, "user_id": waiting_candidate.id},
    )

    assert family.status == "full"
    assert family.active_members_count == 2
    assert cancelled_request is not None
    assert cancelled_request.status == "cancelled"
    assert cancelled_request.cancel_reason == "family_full"
    assert restriction is None


def test_active_request_limit_is_three_per_service(
    db: Session, subscription_service: FamilyService
) -> None:
    candidate = make_user(db, 20)
    families = [
        make_family(db, make_user(db, 30 + index), subscription_service)
        for index in range(4)
    ]
    for family in families[:3]:
        create_join_request(db, candidate, family.id)

    with pytest.raises(HTTPException) as exc:
        create_join_request(db, candidate, families[3].id)

    assert exc.value.status_code == 409
    assert "3 активные заявки" in str(exc.value.detail)


def test_owner_can_create_only_one_open_recruitment_at_a_time(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 40)
    make_family(db, owner, subscription_service)

    with pytest.raises(HTTPException) as exc:
        make_family(db, owner, subscription_service)

    assert exc.value.status_code == 409
    assert exc.value.detail == "OWNER_OPEN_RECRUITMENT_LIMIT_REACHED"


def test_owner_can_update_price_once_per_month(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 45)
    family = make_family(db, owner, subscription_service, max_members=4)

    updated = update_family_price(
        db,
        owner,
        family.id,
        FamilyPriceUpdate(total_price_kzt=4200),
    )

    assert updated.total_price_kzt == 4200
    assert updated.member_share_kzt == 1050
    assert updated.rounding_delta_kzt == 0
    assert updated.price_updated_at is not None

    with pytest.raises(HTTPException) as exc:
        update_family_price(
            db,
            owner,
            family.id,
            FamilyPriceUpdate(total_price_kzt=4300),
        )

    assert exc.value.status_code == 409
    assert exc.value.detail == "FAMILY_PRICE_ALREADY_UPDATED"


def test_owner_can_update_payment_day_before_family_was_full(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 46)
    family = make_family(db, owner, subscription_service)
    next_payment_date = date.today() + timedelta(days=45)

    updated = update_family_payment_day(
        db,
        owner,
        family.id,
        FamilyPaymentDayUpdate(payment_day=18, next_payment_date=next_payment_date),
    )

    assert updated.payment_day == 18
    assert updated.next_payment_date == next_payment_date


def test_payment_day_is_locked_after_family_was_full(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 47)
    candidate = make_user(db, 48)
    family = make_family(db, owner, subscription_service, max_members=2)
    request = create_join_request(db, candidate, family.id)
    approve_join_request(db, owner, request.id)
    db.refresh(family)
    assert family.has_been_full is True

    with pytest.raises(HTTPException) as exc:
        update_family_payment_day(
            db,
            owner,
            family.id,
            FamilyPaymentDayUpdate(
                payment_day=18,
                next_payment_date=date.today() + timedelta(days=45),
            ),
        )

    assert exc.value.status_code == 409
    assert exc.value.detail == "FAMILY_PAYMENT_DAY_LOCKED"


def test_two_self_cancels_block_third_request_to_same_family(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 50)
    candidate = make_user(db, 51)
    family = make_family(db, owner, subscription_service)

    first = create_join_request(db, candidate, family.id)
    cancel_join_request(db, candidate, first.id)
    second = create_join_request(db, candidate, family.id)
    cancel_join_request(db, candidate, second.id)

    with pytest.raises(HTTPException) as exc:
        create_join_request(db, candidate, family.id)

    assert exc.value.status_code == 409
    assert exc.value.detail == "SELF_CANCEL_LIMIT_REACHED"


def test_owner_request_metrics_track_decisions_and_candidate_cancels(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 52)
    first_candidate = make_user(db, 53)
    second_candidate = make_user(db, 54)
    third_candidate = make_user(db, 55)
    family = make_family(db, owner, subscription_service)

    approved_request = create_join_request(db, first_candidate, family.id)
    approved_request.created_at = utcnow() - timedelta(seconds=90)
    db.commit()
    approve_join_request(db, owner, approved_request.id)
    rejected_request = create_join_request(db, second_candidate, family.id)
    reject_join_request(db, owner, rejected_request.id)
    cancelled_request = create_join_request(db, third_candidate, family.id)
    cancel_join_request(db, third_candidate, cancelled_request.id)

    metric = get_family_owner_metric(db, owner.id)

    assert metric is not None
    assert metric.requests_received_count == 3
    assert metric.requests_approved_count == 1
    assert metric.requests_rejected_count == 1
    assert metric.requests_cancelled_by_candidate_count == 1
    assert metric.requests_expired_count == 0
    assert metric.responses_count == 2
    assert metric.response_time_seconds_total >= 90
    assert metric.last_request_received_at is not None
    assert metric.last_response_at is not None


def test_audit_log_is_written_for_family_creation(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 60)
    family = make_family(db, owner, subscription_service)

    actions = list(
        db.scalars(
            select(FamilyAuditLog.action).where(FamilyAuditLog.family_id == family.id)
        ).all()
    )

    assert "family_created" in actions


def test_owner_rules_are_exposed_in_family_response(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 65)
    family = make_family(
        db,
        owner,
        subscription_service,
        owner_rules="Access first, payment after check.",
    )

    response = to_family_out(family)

    assert response.owner_rules == "Access first, payment after check."


def test_payment_requisite_is_hidden_before_access_confirmation(
    db: Session, subscription_service: FamilyService
) -> None:
    owner = make_user(db, 70)
    candidate = make_user(db, 71)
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

    with pytest.raises(HTTPException) as exc:
        get_open_payment_requisite(db, candidate, member.id)

    assert exc.value.status_code == 409
    assert exc.value.detail == "ACCESS_NOT_CONFIRMED"

    mark_access_provided(db, owner, member.id)
    result = confirm_access_received(db, candidate, member.id)

    expected_phone = f"+7700{owner.telegram_user_id % 10_000_000:07d}"
    assert result.payment_requisite.phone == expected_phone


def test_first_payment_uses_calendar_month_at_month_end(
    db: Session,
    subscription_service: FamilyService,
    monkeypatch: pytest.MonkeyPatch,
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
    family.next_payment_date = date(2025, 1, 1)
    monkeypatch.setattr(
        "subsmarket.families.payments.kz_today",
        lambda: date(2025, 1, 31),
    )

    result = confirm_access_received(db, candidate, member.id)

    assert result.payment.period_start == date(2025, 1, 31)
    assert result.payment.period_end == date(2025, 2, 28)
