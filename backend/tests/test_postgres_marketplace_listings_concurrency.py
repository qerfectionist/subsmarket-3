from __future__ import annotations

import os
import threading
import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, delete
from sqlalchemy.orm import sessionmaker

from subsmarket.core.database import utcnow
from subsmarket.identity.models import User
from subsmarket.marketplace.account_models import (
    MarketplaceAccountListing,
    MarketplaceAccountRequest,
    MarketplaceAccountService,
)
from subsmarket.marketplace.account_service import (
    accept_account_request,
    create_account_request,
    get_account_listing_view,
    pause_account_listing,
    resume_account_listing,
)
from subsmarket.marketplace.models import (
    MarketplaceListing,
    MarketplaceListingRequest,
    MarketplaceOperator,
)
from subsmarket.marketplace.schemas import (
    MarketplaceListingCreate,
    MarketplaceRequestCreate,
)
from subsmarket.marketplace.service import (
    accept_marketplace_request,
    create_marketplace_listing,
    create_marketplace_request,
    get_listing_view,
    pause_marketplace_listing,
    resume_marketplace_listing,
)
from subsmarket.notifications.models import NotificationJob

POSTGRES_TEST_DATABASE_URL = os.getenv("POSTGRES_TEST_DATABASE_URL")

pytestmark = pytest.mark.skipif(
    not POSTGRES_TEST_DATABASE_URL,
    reason="POSTGRES_TEST_DATABASE_URL is required for lock tests",
)


def test_parallel_marketplace_accepts_are_independent_without_inventory() -> None:
    assert POSTGRES_TEST_DATABASE_URL is not None
    engine = create_engine(POSTGRES_TEST_DATABASE_URL, pool_size=4, max_overflow=0)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    suffix = uuid.uuid4().hex[:10]

    with session_factory() as db:
        operator = MarketplaceOperator(
            slug=f"inventory-race-{suffix}",
            name="Tele2",
            is_active=True,
            min_lot_gb=Decimal("1.00"),
            max_lot_gb=Decimal("50.00"),
            amount_step_gb=Decimal("1.00"),
            validity_days=7,
        )
        seller = User(
            telegram_user_id=950000000 + int(suffix[:6], 16),
            username=f"inventory_seller_{suffix}",
            first_name="Seller",
        )
        buyers = [
            User(
                telegram_user_id=960000000 + int(suffix[:6], 16) + index,
                username=f"inventory_buyer_{index}_{suffix}",
                first_name=f"Buyer {index}",
            )
            for index in range(2)
        ]
        db.add_all([operator, seller, *buyers])
        db.commit()
        listing = create_marketplace_listing(
            db,
            seller,
            MarketplaceListingCreate(
                operator_slug=operator.slug,
                price_per_gb_kzt=120,
            ),
        )
        requests = [
            create_marketplace_request(
                db,
                buyer,
                listing.id,
                MarketplaceRequestCreate(amount_gb=Decimal("5.00")),
            )
            for buyer in buyers
        ]
        db.commit()
        request_ids = [request.id for request in requests]
        listing_id = listing.id
        operator_id = operator.id
        seller_id = seller.id
        user_ids = [seller.id, *(buyer.id for buyer in buyers)]

    barrier = threading.Barrier(2)
    results: list[str] = []

    def accept(request_id: uuid.UUID) -> None:
        with session_factory() as db:
            seller = db.get(User, seller_id)
            assert seller is not None
            barrier.wait(timeout=10)
            try:
                result = accept_marketplace_request(db, seller, request_id)
                db.commit()
                results.append(result.status)
            except HTTPException as exc:
                db.rollback()
                results.append(str(exc.detail))
            except Exception as exc:  # pragma: no cover - exact database failure
                db.rollback()
                results.append(f"database-error:{type(exc).__name__}:{exc}")

    threads = [
        threading.Thread(target=accept, args=(request_id,), daemon=True)
        for request_id in request_ids
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=15)

    try:
        assert all(not thread.is_alive() for thread in threads)
        assert results.count("accepted") == 2, results
        assert not any(result.startswith("database-error") for result in results)
        with session_factory() as db:
            stored = db.get(MarketplaceListing, listing_id)
            assert stored is not None
    finally:
        with session_factory() as db:
            db.execute(
                delete(NotificationJob).where(
                    NotificationJob.recipient_user_id.in_(user_ids)
                )
            )
            db.execute(
                delete(MarketplaceListingRequest).where(
                    MarketplaceListingRequest.listing_id == listing_id
                )
            )
            db.execute(
                delete(MarketplaceListing).where(MarketplaceListing.id == listing_id)
            )
            db.execute(
                delete(MarketplaceOperator).where(MarketplaceOperator.id == operator_id)
            )
            db.execute(delete(User).where(User.id.in_(user_ids)))
            db.commit()
        engine.dispose()


def test_parallel_account_accepts_keep_listing_active() -> None:
    assert POSTGRES_TEST_DATABASE_URL is not None
    engine = create_engine(POSTGRES_TEST_DATABASE_URL, pool_size=4, max_overflow=0)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    suffix = uuid.uuid4().hex[:10]

    with session_factory() as db:
        service = MarketplaceAccountService(
            slug=f"account-race-{suffix}",
            name="Account Race",
            is_active=True,
        )
        seller = User(
            telegram_user_id=980000000 + int(suffix[:6], 16),
            username=f"account_seller_{suffix}",
            first_name="Seller",
        )
        buyers = [
            User(
                telegram_user_id=990000000 + int(suffix[:6], 16) + index,
                username=f"account_buyer_{index}_{suffix}",
                first_name=f"Buyer {index}",
            )
            for index in range(2)
        ]
        db.add_all([service, seller, *buyers])
        db.commit()
        # The race service is not in the plan catalog, so the row is made directly.
        listing = MarketplaceAccountListing(
            seller_user_id=seller.id,
            service_id=service.id,
            title="Shared account access",
            price_kzt=2500,
            status="active",
            expires_at=utcnow() + timedelta(days=30),
            published_at=utcnow(),
        )
        db.add(listing)
        db.flush()
        requests = [create_account_request(db, buyer, listing.id) for buyer in buyers]
        db.commit()
        request_ids = [request.id for request in requests]
        listing_id = listing.id
        service_id = service.id
        seller_id = seller.id
        user_ids = [seller.id, *(buyer.id for buyer in buyers)]

    barrier = threading.Barrier(2)
    results: list[str] = []

    def accept(request_id: uuid.UUID) -> None:
        with session_factory() as db:
            seller = db.get(User, seller_id)
            assert seller is not None
            barrier.wait(timeout=10)
            try:
                result = accept_account_request(db, seller, request_id)
                db.commit()
                results.append(result.status)
            except HTTPException as exc:
                db.rollback()
                results.append(str(exc.detail))
            except Exception as exc:  # pragma: no cover - exact database failure
                db.rollback()
                results.append(f"database-error:{type(exc).__name__}:{exc}")

    threads = [
        threading.Thread(target=accept, args=(request_id,), daemon=True)
        for request_id in request_ids
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=15)

    try:
        assert all(not thread.is_alive() for thread in threads)
        assert results.count("accepted") == 2, results
        assert not any(result.startswith("database-error") for result in results)
        with session_factory() as db:
            stored = db.get(MarketplaceAccountListing, listing_id)
            assert stored is not None
            assert stored.status == "active"
    finally:
        with session_factory() as db:
            db.execute(
                delete(NotificationJob).where(
                    NotificationJob.recipient_user_id.in_(user_ids)
                )
            )
            db.execute(
                delete(MarketplaceAccountRequest).where(
                    MarketplaceAccountRequest.listing_id == listing_id
                )
            )
            db.execute(
                delete(MarketplaceAccountListing).where(
                    MarketplaceAccountListing.id == listing_id
                )
            )
            db.execute(
                delete(MarketplaceAccountService).where(
                    MarketplaceAccountService.id == service_id
                )
            )
            db.execute(delete(User).where(User.id.in_(user_ids)))
            db.commit()
        engine.dispose()


def test_marketplace_owner_locks_and_unique_views_on_postgres() -> None:
    assert POSTGRES_TEST_DATABASE_URL is not None
    engine = create_engine(POSTGRES_TEST_DATABASE_URL, pool_size=2, max_overflow=0)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    suffix = uuid.uuid4().hex[:10]
    seller_id: uuid.UUID | None = None
    buyer_id: uuid.UUID | None = None
    operator_id: uuid.UUID | None = None
    service_id: uuid.UUID | None = None
    gb_listing_id: uuid.UUID | None = None
    acc_listing_id: uuid.UUID | None = None

    try:
        with session_factory() as db:
            base_tg = 980000000 + int(suffix[:6], 16)
            seller = User(
                telegram_user_id=base_tg,
                username=f"pg_seller_{suffix}",
                first_name="Seller",
            )
            buyer = User(
                telegram_user_id=base_tg + 1,
                username=f"pg_buyer_{suffix}",
                first_name="Buyer",
            )
            operator = MarketplaceOperator(
                slug=f"pg-op-{suffix}",
                name="PG Operator",
                is_active=True,
                min_lot_gb=Decimal("1.00"),
                max_lot_gb=Decimal("50.00"),
                amount_step_gb=Decimal("1.00"),
                validity_days=7,
            )
            service = MarketplaceAccountService(
                slug=f"pg-acc-{suffix}",
                name="PG Service",
                is_active=True,
            )
            db.add_all([seller, buyer, operator, service])
            db.flush()
            seller_id = seller.id
            buyer_id = buyer.id
            operator_id = operator.id
            service_id = service.id

            gb_listing = MarketplaceListing(
                seller_user_id=seller.id,
                listing_type="mobile_data",
                operator_id=operator.id,
                price_per_gb_kzt=150,
                status="active",
                expires_at=utcnow() + timedelta(days=7),
                published_at=utcnow(),
            )
            acc_listing = MarketplaceAccountListing(
                seller_user_id=seller.id,
                service_id=service.id,
                title="PG Test Plan · 1 месяц",
                price_kzt=3000,
                period_months=1,
                delivery="own_account",
                status="active",
                expires_at=utcnow() + timedelta(days=30),
                published_at=utcnow(),
            )
            db.add_all([gb_listing, acc_listing])
            db.flush()
            gb_listing_id = gb_listing.id
            acc_listing_id = acc_listing.id
            db.commit()

        # Verify buyer view deduplication on PostgreSQL ON CONFLICT DO NOTHING.
        assert gb_listing_id is not None and acc_listing_id is not None
        assert seller_id is not None and buyer_id is not None
        for _ in range(2):
            with session_factory() as db:
                buyer_obj = db.get(User, buyer_id)
                assert buyer_obj is not None
                get_listing_view(db, buyer_obj, gb_listing_id)
                get_account_listing_view(db, buyer_obj, acc_listing_id)
                db.commit()

        # Verify owner pause/resume with FOR UPDATE works on PostgreSQL.
        with session_factory() as db:
            seller_obj = db.get(User, seller_id)
            assert seller_obj is not None
            paused_gb = pause_marketplace_listing(db, seller_obj, gb_listing_id)
            paused_acc = pause_account_listing(db, seller_obj, acc_listing_id)
            assert paused_gb.status == "paused"
            assert paused_gb.views_count == 1
            assert paused_acc.status == "paused"
            assert paused_acc.views_count == 1
            resumed_gb = resume_marketplace_listing(db, seller_obj, gb_listing_id)
            resumed_acc = resume_account_listing(db, seller_obj, acc_listing_id)
            assert resumed_gb.status == "active"
            assert resumed_acc.status == "active"
            db.commit()
    finally:
        with session_factory() as db:
            if gb_listing_id is not None:
                db.execute(
                    delete(MarketplaceListing).where(
                        MarketplaceListing.id == gb_listing_id
                    )
                )
            if acc_listing_id is not None:
                db.execute(
                    delete(MarketplaceAccountListing).where(
                        MarketplaceAccountListing.id == acc_listing_id
                    )
                )
            if operator_id is not None:
                db.execute(
                    delete(MarketplaceOperator).where(
                        MarketplaceOperator.id == operator_id
                    )
                )
            if service_id is not None:
                db.execute(
                    delete(MarketplaceAccountService).where(
                        MarketplaceAccountService.id == service_id
                    )
                )
            user_cleanup = [uid for uid in (seller_id, buyer_id) if uid is not None]
            if user_cleanup:
                db.execute(delete(User).where(User.id.in_(user_cleanup)))
            db.commit()
        engine.dispose()
