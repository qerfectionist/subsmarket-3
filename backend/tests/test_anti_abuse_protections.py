from __future__ import annotations

from collections.abc import Iterator
from datetime import timedelta

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from subsmarket.catalog.models import FamilyService
from subsmarket.core.database import Base, kz_today, utcnow
from subsmarket.families.creation import (
    create_family,
    update_family_description,
    update_family_visibility,
)
from subsmarket.families.invites import get_family_invite
from subsmarket.families.members import remove_member
from subsmarket.families.models import Family, FamilyMember
from subsmarket.families.payments import update_family_payment_requisite
from subsmarket.families.requests import approve_join_request, create_join_request
from subsmarket.families.schemas import (
    FamilyCreate,
    FamilyDescriptionUpdate,
    FamilyPaymentRequisiteUpdate,
    FamilyVisibilityUpdate,
)
from subsmarket.identity.models import User
from subsmarket.marketplace.account_listings import (
    archive_account_listing,
    create_account_listing,
)
from subsmarket.marketplace.account_models import (
    MarketplaceAccountListing,
    MarketplaceAccountService,
)
from subsmarket.marketplace.account_schemas import AccountListingCreate
from subsmarket.marketplace.listings import (
    archive_marketplace_listing,
    create_marketplace_listing,
)
from subsmarket.marketplace.models import MarketplaceListing, MarketplaceOperator
from subsmarket.marketplace.schemas import MarketplaceListingCreate
from subsmarket.marketplace.time import as_utc
from subsmarket.models import import_models


@pytest.fixture()
def db() -> Iterator[Session]:
    import_models()
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with factory() as session:
        yield session
    Base.metadata.drop_all(engine)
    engine.dispose()


def _make_user(
    db: Session,
    tg_id: int,
    *,
    pro_days: int | None = None,
) -> User:
    user = User(
        telegram_user_id=tg_id,
        username=f"user_{tg_id}",
        first_name=f"User {tg_id}",
        pro_expires_at=(
            utcnow() + timedelta(days=pro_days) if pro_days is not None else None
        ),
    )
    db.add(user)
    db.flush()
    return user


def _make_service(db: Session) -> FamilyService:
    svc = FamilyService(
        slug="youtube-premium",
        name="YouTube Premium",
        family_type="subscription",
        category="video_streaming",
        status="active",
        max_members=6,
        supported_periods=["monthly", "yearly"],
    )
    db.add(svc)
    db.flush()
    return svc


def _family_payload(
    service: FamilyService,
    *,
    phone: str = "+77011234567",
    max_members: int = 2,
    description: str | None = None,
    owner_rules: str | None = None,
) -> FamilyCreate:
    next_date = kz_today() + timedelta(days=10)
    return FamilyCreate(
        service_id=service.id,
        period="monthly",
        max_members=max_members,
        total_price_kzt=2000,
        payment_day=next_date.day,
        next_payment_date=next_date,
        payment_bank="kaspi",
        payment_phone=phone,
        description=description,
        owner_rules=owner_rules,
    )


def test_protection_1_recreating_listings_preserves_published_at_within_cooldown(
    db: Session,
) -> None:
    seller = _make_user(db, 1001)
    operator = MarketplaceOperator(
        slug="beeline",
        name="Beeline",
        is_active=True,
        min_lot_gb=1,
        max_lot_gb=50,
    )
    account_svc = MarketplaceAccountService(
        slug="chatgpt",
        name="ChatGPT",
        is_active=True,
    )
    db.add_all([operator, account_svc])
    db.flush()

    gb1 = create_marketplace_listing(
        db,
        seller,
        MarketplaceListingCreate(
            operator_slug="beeline",
            sale_mode="per_gb",
            price_per_gb_kzt=70,
            max_gb=20,
        ),
    )
    old_gb_ts = utcnow() - timedelta(hours=5)
    gb1_row = db.get(MarketplaceListing, gb1.id)
    assert gb1_row is not None
    gb1_row.published_at = old_gb_ts
    db.flush()

    archive_marketplace_listing(db, seller, gb1.id)
    gb2 = create_marketplace_listing(
        db,
        seller,
        MarketplaceListingCreate(
            operator_slug="beeline",
            sale_mode="per_gb",
            price_per_gb_kzt=70,
            max_gb=20,
        ),
    )
    assert as_utc(gb2.published_at) == as_utc(old_gb_ts)

    acc1 = create_account_listing(
        db,
        seller,
        AccountListingCreate(
            service_slug="chatgpt",
            plan_code="plus",
            period_months=1,
            delivery="own_account",
            price_kzt=3500,
        ),
    )
    old_acc_ts = utcnow() - timedelta(hours=4)
    acc1_row = db.get(MarketplaceAccountListing, acc1.id)
    assert acc1_row is not None
    acc1_row.published_at = old_acc_ts
    db.flush()

    archive_account_listing(db, seller, acc1.id)
    acc2 = create_account_listing(
        db,
        seller,
        AccountListingCreate(
            service_slug="chatgpt",
            plan_code="plus",
            period_months=1,
            delivery="own_account",
            price_kzt=3500,
        ),
    )
    assert as_utc(acc2.published_at) == as_utc(old_acc_ts)


def test_protection_2_one_open_recruitment_and_auto_hide_on_kick(
    db: Session,
) -> None:
    svc = _make_service(db)
    owner = _make_user(db, 2001)
    twin = _make_user(db, 2002)

    fam1 = create_family(
        db, owner, _family_payload(svc, phone="+77012001001", max_members=2)
    )

    # Cannot open a 2nd recruitment while fam1 still has free slots.
    with pytest.raises(HTTPException) as exc:
        create_family(
            db, owner, _family_payload(svc, phone="+77012001001", max_members=2)
        )
    assert exc.value.status_code == 409
    assert exc.value.detail == "OWNER_OPEN_RECRUITMENT_LIMIT_REACHED"

    # Filling fam1 unlocks creating fam2.
    req = create_join_request(db, twin, fam1.id)
    approve_join_request(db, owner, req.id)
    db.refresh(fam1)
    assert fam1.status == "full"

    fam2 = create_family(
        db, owner, _family_payload(svc, phone="+77012001001", max_members=2)
    )
    assert fam2.is_search_visible is True

    # Kicking twin from fam1 while fam2 is recruiting auto-hides fam1!
    twin_member = db.scalar(
        select(FamilyMember).where(
            FamilyMember.family_id == fam1.id,
            FamilyMember.user_id == twin.id,
        )
    )
    assert twin_member is not None
    twin_member.status = "active"
    db.flush()

    remove_member(db, owner, twin_member.id, reason="other")
    db.refresh(fam1)
    assert fam1.status == "active"
    assert fam1.is_search_visible is False

    # Owner cannot manually toggle fam1 back to visible while fam2 is open.
    with pytest.raises(HTTPException) as vis_exc:
        update_family_visibility(
            db, owner, fam1.id, FamilyVisibilityUpdate(is_search_visible=True)
        )
    assert vis_exc.value.status_code == 409
    assert vis_exc.value.detail == "OWNER_OPEN_RECRUITMENT_LIMIT_REACHED"


def test_protection_3_expired_pro_freezes_recruitment_above_five_families(
    db: Session,
) -> None:
    svc = _make_service(db)
    owner = _make_user(db, 3001, pro_days=30)
    candidate = _make_user(db, 3002)

    families: list[Family] = []
    for idx in range(6):
        fam = create_family(
            db, owner, _family_payload(svc, phone="+77013001001", max_members=2)
        )
        # Fill each family so we can create 6 total (PRO allows 5 open / 10 total).
        filler = _make_user(db, 3100 + idx)
        req = create_join_request(db, filler, fam.id)
        approve_join_request(db, owner, req.id)
        db.refresh(fam)
        assert fam.status == "full"
        families.append(fam)

    # PRO expires.
    owner.pro_expires_at = utcnow() - timedelta(minutes=5)
    db.flush()

    # Release a slot in family #6.
    sixth = families[-1]
    sixth_member = db.scalar(
        select(FamilyMember).where(
            FamilyMember.family_id == sixth.id,
            FamilyMember.role == "member",
        )
    )
    assert sixth_member is not None
    sixth_member.status = "active"
    db.flush()
    remove_member(db, owner, sixth_member.id, reason="other")
    db.refresh(sixth)
    assert sixth.is_search_visible is False

    # Joining via invite code is ALSO frozen until PRO is renewed.
    invite = get_family_invite(db, owner, sixth.id)
    assert invite is not None
    with pytest.raises(HTTPException) as exc:
        create_join_request(db, candidate, sixth.id, invite_code=invite.code)
    assert exc.value.status_code == 409
    assert exc.value.detail == "FAMILY_RECRUITMENT_REQUIRES_PRO"

    # Renewing PRO immediately restores recruitment.
    owner.pro_expires_at = utcnow() + timedelta(days=30)
    db.flush()
    reopened_req = create_join_request(
        db, candidate, sixth.id, invite_code=invite.code
    )
    assert reopened_req.status == "pending"


def test_protection_4_offplatform_contacts_blocked_in_descriptions(
    db: Session,
) -> None:
    svc = _make_service(db)
    owner = _make_user(db, 4001)
    operator = MarketplaceOperator(slug="tele2", name="Tele2", is_active=True)
    db.add(operator)
    db.flush()

    for bad_text in (
        "Пишите в лс @reseller_kz есть всё",
        "Мой канал https://t.me/my_shop_kz",
        "Звоните +7 701 555 44 33",
        "WhatsApp 87071234567",
    ):
        with pytest.raises(HTTPException) as exc:
            create_family(
                db,
                owner,
                _family_payload(svc, phone="+77014001001", description=bad_text),
            )
        assert exc.value.status_code == 422
        assert exc.value.detail == "DESCRIPTION_CONTACTS_FORBIDDEN"

        with pytest.raises(HTTPException) as gb_exc:
            create_marketplace_listing(
                db,
                owner,
                MarketplaceListingCreate(
                    operator_slug="tele2",
                    sale_mode="per_gb",
                    price_per_gb_kzt=75,
                    max_gb=10,
                    description=bad_text,
                ),
            )
        assert gb_exc.value.status_code == 422
        assert gb_exc.value.detail == "DESCRIPTION_CONTACTS_FORBIDDEN"

    # Clean descriptions work normally.
    fam = create_family(
        db,
        owner,
        _family_payload(
            svc,
            phone="+77014001001",
            description="Отвечаю за 5 минут, оплата 15 числа",
        ),
    )
    with pytest.raises(HTTPException) as upd_exc:
        update_family_description(
            db,
            owner,
            fam.id,
            FamilyDescriptionUpdate(description="Пишите @spam_account"),
        )
    assert upd_exc.value.status_code == 422
    assert upd_exc.value.detail == "DESCRIPTION_CONTACTS_FORBIDDEN"


def test_protection_5_payment_phone_hmac_blocks_multiaccount_farming(
    db: Session,
) -> None:
    svc = _make_service(db)
    shared_phone = "+77059998877"
    owner1 = _make_user(db, 5001)
    owner2 = _make_user(db, 5002)
    owner3 = _make_user(db, 5003)

    create_family(db, owner1, _family_payload(svc, phone=shared_phone))
    create_family(db, owner2, _family_payload(svc, phone=shared_phone))

    # 3rd distinct Telegram account using the exact same Kaspi number is blocked.
    with pytest.raises(HTTPException) as exc:
        create_family(db, owner3, _family_payload(svc, phone=shared_phone))
    assert exc.value.status_code == 409
    assert exc.value.detail == "PAYMENT_PHONE_MULTIACCOUNT_LIMIT"

    # Cannot bypass by creating with a clean number and updating requisite later.
    fam3 = create_family(db, owner3, _family_payload(svc, phone="+77051112233"))
    with pytest.raises(HTTPException) as upd_exc:
        update_family_payment_requisite(
            db,
            owner3,
            fam3.id,
            FamilyPaymentRequisiteUpdate(phone=shared_phone),
        )
    assert upd_exc.value.status_code == 409
    assert upd_exc.value.detail == "PAYMENT_PHONE_MULTIACCOUNT_LIMIT"
