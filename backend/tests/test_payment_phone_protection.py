from __future__ import annotations

from collections.abc import Iterator
from datetime import timedelta

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from subsmarket.catalog.models import FamilyService
from subsmarket.core.config import settings
from subsmarket.core.database import Base, kz_today
from subsmarket.families._internal import normalize_payment_phone
from subsmarket.families.creation import create_family
from subsmarket.families.crypto import (
    compute_payment_phone_hmac,
    encrypt_payment_requisite,
)
from subsmarket.families.models import FamilyPaymentRequisite
from subsmarket.families.payments import update_family_payment_requisite
from subsmarket.families.phone_index import backfill_payment_phone_hmacs
from subsmarket.families.schemas import FamilyCreate, FamilyPaymentRequisiteUpdate
from subsmarket.identity.models import User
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


def _make_user(db: Session, tg_id: int) -> User:
    user = User(
        telegram_user_id=tg_id,
        username=f"phone_user_{tg_id}",
        first_name=f"User {tg_id}",
    )
    db.add(user)
    db.flush()
    return user


def _make_service(db: Session) -> FamilyService:
    svc = FamilyService(
        slug="spotify-phone-test",
        name="Spotify",
        family_type="subscription",
        category="music",
        status="active",
        max_members=6,
        supported_periods=["monthly"],
    )
    db.add(svc)
    db.flush()
    return svc


def _family_payload(service: FamilyService, *, phone: str) -> FamilyCreate:
    next_date = kz_today() + timedelta(days=10)
    return FamilyCreate(
        service_id=service.id,
        period="monthly",
        max_members=2,
        total_price_kzt=2000,
        payment_day=next_date.day,
        next_payment_date=next_date,
        payment_bank="kaspi",
        payment_phone=phone,
    )


def test_payment_phone_canonicalization_produces_identical_hmac() -> None:
    assert normalize_payment_phone("77059998877") == "+77059998877"
    assert normalize_payment_phone("+7 (705) 999-88-77") == "+77059998877"
    assert normalize_payment_phone("7 (705) 999-88-77") == "+77059998877"

    h1 = compute_payment_phone_hmac("+77059998877")
    h2 = compute_payment_phone_hmac("77059998877")
    h3 = compute_payment_phone_hmac("+7 (705) 999-88-77")
    assert h1 == h2 == h3


def test_payment_phone_multiaccount_limit_cannot_be_bypassed_by_format(
    db: Session,
) -> None:
    svc = _make_service(db)
    owner1 = _make_user(db, 8101)
    owner2 = _make_user(db, 8102)
    owner3 = _make_user(db, 8103)

    create_family(db, owner1, _family_payload(svc, phone="+77051112233"))
    create_family(db, owner2, _family_payload(svc, phone="77051112233"))

    with pytest.raises(HTTPException) as exc:
        create_family(db, owner3, _family_payload(svc, phone="7 (705) 111-22-33"))
    assert exc.value.status_code == 409
    assert exc.value.detail == "PAYMENT_PHONE_MULTIACCOUNT_LIMIT"

    fam3 = create_family(db, owner3, _family_payload(svc, phone="+77059990001"))
    with pytest.raises(HTTPException) as upd_exc:
        update_family_payment_requisite(
            db,
            owner3,
            fam3.id,
            FamilyPaymentRequisiteUpdate(phone="77051112233"),
        )
    assert upd_exc.value.status_code == 409
    assert upd_exc.value.detail == "PAYMENT_PHONE_MULTIACCOUNT_LIMIT"


def test_backfill_payment_phone_hmacs_enforces_limit_on_legacy_rows(
    db: Session,
) -> None:
    svc = _make_service(db)
    owner1 = _make_user(db, 8201)
    owner2 = _make_user(db, 8202)
    owner3 = _make_user(db, 8203)

    fam1 = create_family(db, owner1, _family_payload(svc, phone="+77071234567"))
    fam2 = create_family(db, owner2, _family_payload(svc, phone="+77071234567"))

    # Simulate legacy pre-0047 rows with NULL phone_hmac and non-canonical phone.
    req1 = db.scalar(
        select(FamilyPaymentRequisite).where(
            FamilyPaymentRequisite.family_id == fam1.id
        )
    )
    req2 = db.scalar(
        select(FamilyPaymentRequisite).where(
            FamilyPaymentRequisite.family_id == fam2.id
        )
    )
    assert req1 is not None and req2 is not None
    req1.phone_hmac = None
    req2.phone_hmac = None
    req2.encrypted_phone = encrypt_payment_requisite("77071234567")
    db.flush()

    updated = backfill_payment_phone_hmacs(db)
    assert updated == 2
    assert (
        req1.phone_hmac
        == req2.phone_hmac
        == compute_payment_phone_hmac("+77071234567")
    )

    with pytest.raises(HTTPException) as exc:
        create_family(db, owner3, _family_payload(svc, phone="77071234567"))
    assert exc.value.status_code == 409
    assert exc.value.detail == "PAYMENT_PHONE_MULTIACCOUNT_LIMIT"


def test_payment_phone_hmac_survives_secret_rotation_and_recompute(
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    svc = _make_service(db)
    owner1 = _make_user(db, 8301)
    owner2 = _make_user(db, 8302)
    owner3 = _make_user(db, 8303)

    monkeypatch.setattr(settings, "payment_requisite_secret", "secret-v1")
    monkeypatch.setattr(settings, "payment_requisite_previous_secrets", "")

    create_family(db, owner1, _family_payload(svc, phone="+77081112233"))
    create_family(db, owner2, _family_payload(svc, phone="77081112233"))

    # Rotate secret while keeping secret-v1 in previous secrets.
    monkeypatch.setattr(settings, "payment_requisite_secret", "secret-v2")
    monkeypatch.setattr(settings, "payment_requisite_previous_secrets", "secret-v1")

    # Zero-downtime: rows hashed with secret-v1 still block owner3 before recompute.
    with pytest.raises(HTTPException) as exc:
        create_family(db, owner3, _family_payload(svc, phone="+77081112233"))
    assert exc.value.status_code == 409
    assert exc.value.detail == "PAYMENT_PHONE_MULTIACCOUNT_LIMIT"

    # Explicit recompute migrates all indexes (and ciphertexts) to secret-v2.
    updated = backfill_payment_phone_hmacs(db, force_recompute=True, reencrypt=True)
    assert updated == 2

    # Dropping secret-v1 still blocks owner3 because indexes are now under secret-v2.
    monkeypatch.setattr(settings, "payment_requisite_previous_secrets", "")
    with pytest.raises(HTTPException) as exc_after:
        create_family(db, owner3, _family_payload(svc, phone="77081112233"))
    assert exc_after.value.status_code == 409
    assert exc_after.value.detail == "PAYMENT_PHONE_MULTIACCOUNT_LIMIT"
