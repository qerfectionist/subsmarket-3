from __future__ import annotations

from collections.abc import Iterator
from datetime import date, timedelta

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from subsmarket.bot.service import handle_telegram_update
from subsmarket.catalog.models import FamilyService
from subsmarket.core.database import Base
from subsmarket.families.invites import (
    normalize_family_invite_code,
    resolve_family_invite,
)
from subsmarket.families.models import FamilyInvite, FamilyMember
from subsmarket.families.moderation import (
    moderate_yearly_family,
    upload_payment_proof,
)
from subsmarket.families.queries import family_visible_to_user
from subsmarket.families.schemas import (
    FamilyCreate,
    FamilyPaymentDayUpdate,
    PrepaymentPeriodsCreate,
)
from subsmarket.families.service import (
    approve_join_request,
    cancel_member_before_access,
    create_family,
    create_join_request,
    get_family_invite,
    record_owner_prepaid_periods,
    update_family_payment_day,
)
from subsmarket.identity.models import User
from subsmarket.models import import_models

TINY_PNG_B64 = (
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAA"
    "fFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)


class DummyBotApi:
    def __init__(self) -> None:
        self.calls: list[tuple[str, dict]] = []

    def call(self, method: str, payload: dict) -> dict:
        self.calls.append((method, payload))
        return {"ok": True, "result": {}}

    def send_photo(self, **kwargs: object) -> dict:
        self.calls.append(("sendPhoto", dict(kwargs)))
        return {"photo": [{"file_id": "test_photo_id"}]}


class FakeSender:
    def __init__(self) -> None:
        self.messages: list[tuple[int, str]] = []

    def send_message(self, telegram_user_id: int, text: str) -> None:
        self.messages.append((telegram_user_id, text))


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


def make_service(db: Session, *, periods: list[str] | None = None) -> FamilyService:
    service = FamilyService(
        slug="test-streaming",
        name="Test Streaming",
        variant=None,
        family_type="subscription",
        category="video_streaming",
        subcategory=None,
        max_members=4,
        supported_periods=periods or ["monthly", "yearly"],
        status="active",
        service_metadata={},
    )
    db.add(service)
    db.commit()
    db.refresh(service)
    return service


def make_user(db: Session, index: int, *, is_admin: bool = False) -> User:
    tg_id = 700000 + index
    user = User(
        telegram_user_id=tg_id,
        username=f"user_{index}",
        first_name=f"User {index}",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def test_invite_code_strictly_six_digits(db: Session) -> None:
    service = make_service(db)
    owner = make_user(db, 1)
    family = create_family(
        db,
        owner,
        FamilyCreate(
            service_id=service.id,
            period="monthly",
            max_members=4,
            total_price_kzt=4000,
            payment_day=10,
            next_payment_date=date.today() + timedelta(days=20),
            payment_bank="kaspi",
            payment_phone="+77001234567",
        ),
    )

    invite = get_family_invite(db, owner, family.id)
    assert invite is not None
    assert len(invite.code) == 6
    assert invite.code.isdigit()
    assert normalize_family_invite_code(invite.code) == invite.code
    assert normalize_family_invite_code(f"invite_{invite.code}") == invite.code

    with pytest.raises(HTTPException) as exc:
        normalize_family_invite_code("12345")
    assert exc.value.status_code == 400

    with pytest.raises(HTTPException) as exc:
        normalize_family_invite_code("12345678")
    assert exc.value.status_code == 400

    bad_invite = FamilyInvite(family_id=family.id, code="12345678", status="active")
    db.add(bad_invite)
    with pytest.raises(IntegrityError):
        db.flush()
    db.rollback()


def test_yearly_family_creation_and_moderation(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        "subsmarket.core.config.settings.telegram_admin_ids", "700999"
    )
    admin_id = 700999
    service = make_service(db)
    owner = make_user(db, 2)
    outsider = make_user(db, 3)

    # 0. Untrusted user cannot upload proof or create yearly family
    with pytest.raises(HTTPException) as exc:
        upload_payment_proof(
            db,
            owner,
            content_base64=TINY_PNG_B64,
            content_type="image/png",
        )
    assert exc.value.status_code == 403
    assert exc.value.detail == "TRUSTED_ORGANIZER_REQUIRED"

    # Admin verifies owner via bot command
    fake_sender = FakeSender()
    verify_res = handle_telegram_update(
        {
            "message": {
                "chat": {"id": admin_id, "type": "private"},
                "from": {"id": admin_id},
                "text": f"/verify @{owner.username}",
            }
        },
        db=db,
        sender=fake_sender,
    )
    assert verify_res["action"] == "USER_VERIFIED"
    assert len(fake_sender.messages) == 1
    db.refresh(owner)
    assert owner.is_trusted_organizer is True

    # 1. Yearly family without payment proof is rejected
    with pytest.raises(HTTPException) as exc:
        create_family(
            db,
            owner,
            FamilyCreate(
                service_id=service.id,
                period="yearly",
                max_members=4,
                total_price_kzt=12000,
                payment_day=1,
                next_payment_date=date.today() + timedelta(days=360),
                payment_bank="kaspi",
                payment_phone="+77001234567",
            ),
        )
    assert exc.value.status_code == 400
    assert exc.value.detail == "YEARLY_PAYMENT_PROOF_REQUIRED"

    # 2. Upload payment proof
    proof = upload_payment_proof(
        db,
        owner,
        content_base64=TINY_PNG_B64,
        content_type="image/png",
    )
    assert proof.status == "uploaded"
    assert proof.sha256 is not None

    # 3. Create yearly family with proof -> pending_review
    family = create_family(
        db,
        owner,
        FamilyCreate(
            service_id=service.id,
            period="yearly",
            max_members=4,
            total_price_kzt=12000,
            payment_day=1,
            next_payment_date=date.today() + timedelta(days=360),
            payment_bank="kaspi",
            payment_phone="+77001234567",
            payment_proof_id=proof.id,
        ),
    )
    assert family.status == "pending_review"
    assert family.payment_proof_verified_at is None
    assert proof.family_id == family.id
    assert proof.status == "pending"

    # 4. Proof cannot be reused
    with pytest.raises(HTTPException) as exc:
        create_family(
            db,
            owner,
            FamilyCreate(
                service_id=service.id,
                period="yearly",
                max_members=4,
                total_price_kzt=12000,
                payment_day=1,
                next_payment_date=date.today() + timedelta(days=360),
                payment_bank="kaspi",
                payment_phone="+77001234567",
                payment_proof_id=proof.id,
            ),
        )
    assert exc.value.status_code == 409
    assert exc.value.detail == "PAYMENT_PROOF_ALREADY_USED"

    # 5. Visibility and invite resolution while pending_review
    assert family_visible_to_user(db, owner, family) is True
    assert family_visible_to_user(db, outsider, family) is False

    invite = get_family_invite(db, owner, family.id)
    assert invite is not None
    with pytest.raises(HTTPException) as exc:
        resolve_family_invite(db, outsider, invite.code)
    assert exc.value.status_code == 410

    # 6. Yearly family payment day is locked
    with pytest.raises(HTTPException) as exc:
        update_family_payment_day(
            db,
            owner,
            family.id,
            FamilyPaymentDayUpdate(
                payment_day=15,
                next_payment_date=date.today() + timedelta(days=15),
            ),
        )
    assert exc.value.status_code == 409
    assert exc.value.detail == "YEARLY_PAYMENT_DAY_LOCKED"

    # 7. Bot moderation callback by non-admin is forbidden
    dummy_api = DummyBotApi()
    res = handle_telegram_update(
        {
            "callback_query": {
                "id": "cb1",
                "from": {"id": 12345},
                "data": f"mod_approve:{family.id}",
            }
        },
        db=db,
        api=dummy_api,
    )
    assert res["reason"] == "MODERATION_FORBIDDEN"

    # 8. Bot moderation approve by admin
    res = handle_telegram_update(
        {
            "callback_query": {
                "id": "cb2",
                "from": {"id": admin_id},
                "data": f"mod_approve:{family.id}",
                "message": {
                    "chat": {"id": admin_id},
                    "message_id": 99,
                    "caption": "Cap",
                },
            }
        },
        db=db,
        api=dummy_api,
    )
    assert res["action"] == "FAMILY_MODERATION_APPROVED"
    db.refresh(family)
    assert family.status == "active"
    assert family.payment_proof_verified_at is not None
    assert proof.status == "approved"

    # 9. Now invite resolves for outsiders
    resolved = resolve_family_invite(db, outsider, invite.code)
    assert resolved.family.id == family.id

    # 10. Yearly prepayment limit: cannot prepay > 1 period
    req = create_join_request(db, outsider, family.id)
    approve_join_request(db, owner, req.id)
    member = db.scalar(
        select(FamilyMember).where(
            FamilyMember.family_id == family.id,
            FamilyMember.user_id == outsider.id,
        )
    )
    assert member is not None
    member.status = "active"
    db.flush()

    with pytest.raises(HTTPException) as exc:
        record_owner_prepaid_periods(
            db,
            owner,
            member.id,
            PrepaymentPeriodsCreate(periods=2),
        )
    assert exc.value.status_code == 409
    assert exc.value.detail == "YEARLY_PREPAYMENT_LIMIT_REACHED"


def test_yearly_family_recruitment_closes_permanently_once_full(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    service = make_service(db)
    owner = make_user(db, 10)
    owner.is_trusted_organizer = True
    db.flush()
    u1 = make_user(db, 11)
    u2 = make_user(db, 12)
    late_user = make_user(db, 13)

    proof = upload_payment_proof(
        db,
        owner,
        content_base64=TINY_PNG_B64,
        content_type="image/png",
    )
    family = create_family(
        db,
        owner,
        FamilyCreate(
            service_id=service.id,
            period="yearly",
            max_members=3,  # owner + 2 members
            total_price_kzt=15000,
            payment_day=1,
            next_payment_date=date.today() + timedelta(days=360),
            payment_bank="kaspi",
            payment_phone="+77001234567",
            payment_proof_id=proof.id,
        ),
    )
    family = moderate_yearly_family(db, family.id, decision="approve")
    assert family.status == "active"
    assert family.has_been_full is False

    # Fill slot 1
    req1 = create_join_request(db, u1, family.id)
    approve_join_request(db, owner, req1.id)
    db.refresh(family)
    assert family.status == "active"
    assert family.has_been_full is False

    # Fill slot 2 -> now full!
    req2 = create_join_request(db, u2, family.id)
    approve_join_request(db, owner, req2.id)
    db.refresh(family)
    assert family.status == "full"
    assert family.has_been_full is True

    # In yearly family with has_been_full=True, it stays 'full'
    # and recruitment is closed forever even after a member is cancelled/removed.
    member1 = db.scalar(
        select(FamilyMember).where(
            FamilyMember.family_id == family.id,
            FamilyMember.user_id == u1.id,
        )
    )
    assert member1 is not None
    cancel_member_before_access(db, owner, member1.id)
    db.refresh(family)
    assert family.status == "full"
    assert family.has_been_full is True

    # Attempting to request join fails with 409 YEARLY_FAMILY_RECRUITMENT_CLOSED
    with pytest.raises(HTTPException) as exc:
        create_join_request(db, late_user, family.id)
    assert exc.value.status_code == 409
    assert exc.value.detail == "YEARLY_FAMILY_RECRUITMENT_CLOSED"
