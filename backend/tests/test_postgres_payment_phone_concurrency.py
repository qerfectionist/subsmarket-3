from __future__ import annotations

import os
import threading
import uuid
from datetime import timedelta

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, delete
from sqlalchemy.orm import sessionmaker

from subsmarket.catalog.models import FamilyService
from subsmarket.core.config import settings
from subsmarket.core.database import kz_today
from subsmarket.families.models import Family
from subsmarket.families.schemas import FamilyCreate, FamilyPaymentRequisiteUpdate
from subsmarket.families.service import (
    create_family,
    update_family_payment_requisite,
)
from subsmarket.identity.models import User

POSTGRES_TEST_DATABASE_URL = os.getenv("POSTGRES_TEST_DATABASE_URL")

pytestmark = pytest.mark.skipif(
    not POSTGRES_TEST_DATABASE_URL,
    reason="POSTGRES_TEST_DATABASE_URL is required for PostgreSQL lock tests",
)


def _family_payload(service_id: uuid.UUID, phone: str) -> FamilyCreate:
    next_date = kz_today() + timedelta(days=10)
    return FamilyCreate(
        service_id=service_id,
        period="monthly",
        max_members=2,
        total_price_kzt=2000,
        payment_day=next_date.day,
        next_payment_date=next_date,
        payment_bank="kaspi",
        payment_phone=phone,
    )


def test_postgres_concurrent_create_family_enforces_payment_phone_limit() -> None:
    assert POSTGRES_TEST_DATABASE_URL is not None
    engine = create_engine(POSTGRES_TEST_DATABASE_URL, pool_size=6, max_overflow=0)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    suffix = uuid.uuid4().hex[:8]
    owner_count = settings.max_owners_per_payment_phone + 2
    # Use a unique 10-digit suffix per run to isolate from other test rows.
    digits = f"709{int(suffix, 16) % 10_000_000:07d}"
    phone_variants = [
        f"+7{digits}",
        f"7{digits}",
        f"+7 ({digits[:3]}) {digits[3:6]}-{digits[6:]}",
        f"7 {digits[:3]} {digits[3:6]} {digits[6:]}",
    ]
    service_id: uuid.UUID | None = None
    user_ids: list[uuid.UUID] = []

    try:
        with session_factory() as db:
            service = FamilyService(
                slug=f"pg-phone-create-{suffix}",
                name="PG Phone Create",
                family_type="subscription",
                category="video_streaming",
                max_members=4,
                supported_periods=["monthly"],
                status="active",
                service_metadata={},
            )
            db.add(service)
            db.flush()
            service_id = service.id
            base_tg = 9_100_000_000 + (int(suffix, 16) % 100_000_000)
            for idx in range(owner_count):
                user = User(
                    telegram_user_id=base_tg + idx,
                    username=f"pg_phone_create_{suffix}_{idx}",
                    first_name=f"Owner {idx}",
                )
                db.add(user)
                db.flush()
                user_ids.append(user.id)
            db.commit()

        assert service_id is not None
        barrier = threading.Barrier(owner_count)
        outcomes: list[str] = []
        lock = threading.Lock()

        def worker(idx: int) -> None:
            with session_factory() as db:
                user = db.get(User, user_ids[idx])
                assert user is not None
                barrier.wait(timeout=10)
                try:
                    create_family(
                        db,
                        user,
                        _family_payload(
                            service_id,
                            phone_variants[idx % len(phone_variants)],
                        ),
                    )
                    db.commit()
                    result = "ok"
                except HTTPException as exc:
                    db.rollback()
                    result = f"{exc.status_code}:{exc.detail}"
                with lock:
                    outcomes.append(result)

        threads = [
            threading.Thread(target=worker, args=(idx,)) for idx in range(owner_count)
        ]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=15)

        assert outcomes.count("ok") == settings.max_owners_per_payment_phone
        assert (
            outcomes.count("409:PAYMENT_PHONE_MULTIACCOUNT_LIMIT")
            == owner_count - settings.max_owners_per_payment_phone
        )
    finally:
        with session_factory() as db:
            if user_ids:
                db.execute(delete(Family).where(Family.owner_user_id.in_(user_ids)))
                db.execute(delete(User).where(User.id.in_(user_ids)))
            if service_id is not None:
                db.execute(delete(FamilyService).where(FamilyService.id == service_id))
            db.commit()
        engine.dispose()


def test_postgres_concurrent_update_requisite_enforces_payment_phone_limit() -> None:
    assert POSTGRES_TEST_DATABASE_URL is not None
    engine = create_engine(POSTGRES_TEST_DATABASE_URL, pool_size=6, max_overflow=0)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    suffix = uuid.uuid4().hex[:8]
    owner_count = settings.max_owners_per_payment_phone + 2
    target_digits = f"708{int(suffix, 16) % 10_000_000:07d}"
    phone_variants = [
        f"+7{target_digits}",
        f"7{target_digits}",
        f"+7 ({target_digits[:3]}) {target_digits[3:6]}-{target_digits[6:]}",
        f"7-{target_digits[:3]}-{target_digits[3:]}",
    ]
    service_id: uuid.UUID | None = None
    user_ids: list[uuid.UUID] = []
    family_ids: list[uuid.UUID] = []

    try:
        with session_factory() as db:
            service = FamilyService(
                slug=f"pg-phone-upd-{suffix}",
                name="PG Phone Update",
                family_type="subscription",
                category="video_streaming",
                max_members=4,
                supported_periods=["monthly"],
                status="active",
                service_metadata={},
            )
            db.add(service)
            db.flush()
            service_id = service.id
            base_tg = 9_200_000_000 + (int(suffix, 16) % 100_000_000)
            for idx in range(owner_count):
                user = User(
                    telegram_user_id=base_tg + idx,
                    username=f"pg_phone_upd_{suffix}_{idx}",
                    first_name=f"Owner {idx}",
                )
                db.add(user)
                db.flush()
                user_ids.append(user.id)
                initial_digits = f"700{(int(suffix, 16) + idx) % 10_000_000:07d}"
                fam = create_family(
                    db, user, _family_payload(service.id, f"+7{initial_digits}")
                )
                family_ids.append(fam.id)
            db.commit()

        barrier = threading.Barrier(owner_count)
        outcomes: list[str] = []
        lock = threading.Lock()

        def worker(idx: int) -> None:
            with session_factory() as db:
                user = db.get(User, user_ids[idx])
                assert user is not None
                barrier.wait(timeout=10)
                try:
                    update_family_payment_requisite(
                        db,
                        user,
                        family_ids[idx],
                        FamilyPaymentRequisiteUpdate(
                            phone=phone_variants[idx % len(phone_variants)]
                        ),
                    )
                    db.commit()
                    result = "ok"
                except HTTPException as exc:
                    db.rollback()
                    result = f"{exc.status_code}:{exc.detail}"
                with lock:
                    outcomes.append(result)

        threads = [
            threading.Thread(target=worker, args=(idx,)) for idx in range(owner_count)
        ]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=15)

        assert outcomes.count("ok") == settings.max_owners_per_payment_phone
        assert (
            outcomes.count("409:PAYMENT_PHONE_MULTIACCOUNT_LIMIT")
            == owner_count - settings.max_owners_per_payment_phone
        )
    finally:
        with session_factory() as db:
            if user_ids:
                db.execute(delete(Family).where(Family.owner_user_id.in_(user_ids)))
                db.execute(delete(User).where(User.id.in_(user_ids)))
            if service_id is not None:
                db.execute(delete(FamilyService).where(FamilyService.id == service_id))
            db.commit()
        engine.dispose()
