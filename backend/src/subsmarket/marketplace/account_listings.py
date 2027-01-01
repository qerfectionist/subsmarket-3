from __future__ import annotations

from datetime import timedelta
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from subsmarket.core.config import settings
from subsmarket.core.database import utcnow
from subsmarket.core.idempotency import claim_idempotency, complete_idempotency
from subsmarket.identity.models import User
from subsmarket.marketplace.account_catalog import (
    catalog_service,
    find_plan,
    listing_title,
)
from subsmarket.marketplace.account_models import (
    MarketplaceAccountListing,
    MarketplaceAccountRequest,
    MarketplaceAccountService,
)
from subsmarket.marketplace.account_queries import to_account_listing_out
from subsmarket.marketplace.account_schemas import (
    AccountListingCreate,
    AccountListingOut,
    AccountListingUpdate,
)
from subsmarket.marketplace.time import as_utc
from subsmarket.notifications.service import enqueue_notification


def create_account_listing(
    db: Session,
    user: User,
    data: AccountListingCreate,
    *,
    idempotency_key: str | None = None,
) -> AccountListingOut:
    _require_username(user)
    claim = claim_idempotency(
        db,
        user_id=user.id,
        operation="account_listing.create",
        idempotency_key=idempotency_key,
        payload=data.model_dump(mode="json"),
        resource_type="account_listing",
    )
    if claim.is_replay:
        return to_account_listing_out(_get_listing(db, claim.resource_id), user.id)
    _ensure_active_listings_limit(db, user.id)
    service = _get_active_service(db, data.service_slug)
    title = _plan_title(service, data.plan_code, data.period_months, data.delivery)
    _ensure_no_duplicate_terms(
        db,
        user.id,
        service.id,
        plan_code=data.plan_code,
        period_months=data.period_months,
        delivery=data.delivery,
    )
    now = utcnow()
    published_at = _effective_recreate_published_at(
        db,
        user,
        service.id,
        plan_code=data.plan_code,
        period_months=data.period_months,
        delivery=data.delivery,
        now=now,
    )
    listing = MarketplaceAccountListing(
        seller_user_id=user.id,
        service_id=service.id,
        title=title,
        price_kzt=data.price_kzt,
        description=None,
        plan_code=data.plan_code,
        period_months=data.period_months,
        delivery=data.delivery,
        status="active",
        expires_at=now + timedelta(days=settings.marketplace_account_listing_days),
        published_at=published_at,
    )
    listing.seller = user
    listing.service = service
    try:
        with db.begin_nested():
            db.add(listing)
            db.flush()
    except IntegrityError as exc:
        raise HTTPException(
            status_code=409, detail="ACCOUNT_LISTING_DUPLICATE_EXISTS"
        ) from exc
    complete_idempotency(claim, resource_type="account_listing", resource_id=listing.id)
    return to_account_listing_out(listing, user.id)


def update_account_listing(
    db: Session,
    user: User,
    listing_id: UUID,
    data: AccountListingUpdate,
    *,
    idempotency_key: str | None = None,
) -> AccountListingOut:
    claim = claim_idempotency(
        db,
        user_id=user.id,
        operation="account_listing.update",
        idempotency_key=idempotency_key,
        payload={
            "listing_id": str(listing_id),
            **data.model_dump(mode="json", exclude_unset=True),
        },
        resource_type="account_listing",
    )
    if claim.is_replay:
        return to_account_listing_out(_get_listing(db, claim.resource_id), user.id)
    listing = _get_owned_listing_for_update(db, user.id, listing_id)
    if listing.status not in {"active", "paused", "expired"}:
        raise HTTPException(status_code=409, detail="ACCOUNT_LISTING_NOT_EDITABLE")
    if listing.plan_code is not None and (
        ("plan_code" in data.model_fields_set and data.plan_code != listing.plan_code)
        or (
            "period_months" in data.model_fields_set
            and data.period_months != listing.period_months
        )
        or ("delivery" in data.model_fields_set and data.delivery != listing.delivery)
    ):
        raise HTTPException(
            status_code=409, detail="ACCOUNT_LISTING_TERMS_IMMUTABLE"
        )
    plan_fields = {"plan_code", "period_months", "delivery"} & data.model_fields_set
    if plan_fields and listing.plan_code is None:
        plan_code = data.plan_code if "plan_code" in plan_fields else listing.plan_code
        months = (
            data.period_months
            if "period_months" in plan_fields
            else listing.period_months
        )
        delivery = data.delivery if "delivery" in plan_fields else listing.delivery
        if plan_code is None or months is None or delivery is None:
            raise HTTPException(status_code=422, detail="ACCOUNT_PLAN_REQUIRED")
        _ensure_no_duplicate_terms(
            db,
            user.id,
            listing.service_id,
            plan_code=plan_code,
            period_months=months,
            delivery=delivery,
            exclude_listing_id=listing.id,
        )
        listing.title = _plan_title(listing.service, plan_code, months, delivery)
        listing.plan_code = plan_code
        listing.period_months = months
        listing.delivery = delivery
        # Listings from before the catalog lose their free text with the new plan.
        listing.description = None
    if "price_kzt" in data.model_fields_set:
        if data.price_kzt is None:
            raise HTTPException(status_code=422, detail="ACCOUNT_PRICE_REQUIRED")
        listing.price_kzt = data.price_kzt
    listing.updated_at = utcnow()
    try:
        with db.begin_nested():
            db.flush()
    except IntegrityError as exc:
        raise HTTPException(
            status_code=409, detail="ACCOUNT_LISTING_DUPLICATE_EXISTS"
        ) from exc
    complete_idempotency(claim, resource_type="account_listing", resource_id=listing.id)
    return to_account_listing_out(listing, user.id)


def pause_account_listing(
    db: Session, user: User, listing_id: UUID, *, idempotency_key: str | None = None
) -> AccountListingOut:
    return _set_status(
        db,
        user,
        listing_id,
        operation="account_listing.pause",
        allowed={"active"},
        target="paused",
        idempotency_key=idempotency_key,
    )


def resume_account_listing(
    db: Session, user: User, listing_id: UUID, *, idempotency_key: str | None = None
) -> AccountListingOut:
    return _set_status(
        db,
        user,
        listing_id,
        operation="account_listing.resume",
        allowed={"paused"},
        target="active",
        idempotency_key=idempotency_key,
        require_unexpired=True,
    )


def renew_account_listing(
    db: Session, user: User, listing_id: UUID, *, idempotency_key: str | None = None
) -> AccountListingOut:
    claim = claim_idempotency(
        db,
        user_id=user.id,
        operation="account_listing.renew",
        idempotency_key=idempotency_key,
        payload={"listing_id": str(listing_id)},
        resource_type="account_listing",
    )
    if claim.is_replay:
        return to_account_listing_out(_get_listing(db, claim.resource_id), user.id)
    listing = _get_owned_listing_for_update(db, user.id, listing_id)
    if listing.status == "archived":
        raise HTTPException(status_code=409, detail="ACCOUNT_LISTING_ARCHIVED")
    if not listing.service.is_active:
        raise HTTPException(status_code=409, detail="ACCOUNT_SERVICE_UNAVAILABLE")
    now = utcnow()
    renew_available_at = as_utc(listing.expires_at) - timedelta(
        days=settings.marketplace_listing_expiry_reminder_days
    )
    if listing.status != "expired" and now < renew_available_at:
        raise HTTPException(status_code=409, detail="ACCOUNT_LISTING_RENEW_TOO_EARLY")
    listing.expires_at = now + timedelta(days=settings.marketplace_account_listing_days)
    listing.published_at = now
    listing.expiry_reminder_sent_at = None
    if listing.status == "expired":
        listing.status = "active"
    listing.updated_at = now
    complete_idempotency(claim, resource_type="account_listing", resource_id=listing.id)
    db.flush()
    return to_account_listing_out(listing, user.id)


def archive_account_listing(
    db: Session, user: User, listing_id: UUID, *, idempotency_key: str | None = None
) -> AccountListingOut:
    result = _set_status(
        db,
        user,
        listing_id,
        operation="account_listing.archive",
        allowed={"active", "paused", "expired"},
        target="archived",
        idempotency_key=idempotency_key,
    )
    _expire_pending_requests(db, listing_id, message="Объявление больше неактуально.")
    db.flush()
    return result


def _set_status(
    db: Session,
    user: User,
    listing_id: UUID,
    *,
    operation: str,
    allowed: set[str],
    target: str,
    idempotency_key: str | None,
    require_unexpired: bool = False,
) -> AccountListingOut:
    claim = claim_idempotency(
        db,
        user_id=user.id,
        operation=operation,
        idempotency_key=idempotency_key,
        payload={"listing_id": str(listing_id)},
        resource_type="account_listing",
    )
    if claim.is_replay:
        return to_account_listing_out(_get_listing(db, claim.resource_id), user.id)
    listing = _get_owned_listing_for_update(db, user.id, listing_id)
    if target == "active" and not listing.service.is_active:
        raise HTTPException(status_code=409, detail="ACCOUNT_SERVICE_UNAVAILABLE")
    if require_unexpired and as_utc(listing.expires_at) <= utcnow():
        raise HTTPException(status_code=409, detail="ACCOUNT_LISTING_RENEW_REQUIRED")
    if listing.status == target:
        complete_idempotency(
            claim, resource_type="account_listing", resource_id=listing.id
        )
        return to_account_listing_out(listing, user.id)
    if listing.status not in allowed:
        raise HTTPException(status_code=409, detail="ACCOUNT_LISTING_STATUS_CONFLICT")
    listing.status = target
    listing.updated_at = utcnow()
    complete_idempotency(claim, resource_type="account_listing", resource_id=listing.id)
    db.flush()
    return to_account_listing_out(listing, user.id)


def _get_listing(db: Session, listing_id: UUID | None) -> MarketplaceAccountListing:
    if listing_id is None:
        raise RuntimeError("Account listing id is missing")
    listing = db.scalar(
        select(MarketplaceAccountListing)
        .options(
            joinedload(MarketplaceAccountListing.service),
            joinedload(MarketplaceAccountListing.seller),
        )
        .where(MarketplaceAccountListing.id == listing_id)
    )
    if listing is None:
        raise HTTPException(status_code=404, detail="ACCOUNT_LISTING_NOT_FOUND")
    return listing


def _get_owned_listing_for_update(
    db: Session, user_id: UUID, listing_id: UUID
) -> MarketplaceAccountListing:
    listing = db.scalar(
        select(MarketplaceAccountListing)
        .options(
            selectinload(MarketplaceAccountListing.service),
            selectinload(MarketplaceAccountListing.seller),
        )
        .where(MarketplaceAccountListing.id == listing_id)
        .with_for_update()
    )
    if listing is None:
        raise HTTPException(status_code=404, detail="ACCOUNT_LISTING_NOT_FOUND")
    if listing.seller_user_id != user_id:
        raise HTTPException(status_code=403, detail="ACCOUNT_LISTING_OWNER_REQUIRED")
    return listing


def _get_active_service(db: Session, slug: str) -> MarketplaceAccountService:
    service = db.scalar(
        select(MarketplaceAccountService)
        .where(MarketplaceAccountService.slug == slug)
        .where(MarketplaceAccountService.is_active.is_(True))
    )
    if service is None:
        raise HTTPException(status_code=422, detail="ACCOUNT_SERVICE_UNAVAILABLE")
    return service


def _plan_title(
    service: MarketplaceAccountService, plan_code: str, months: int, delivery: str
) -> str:
    entry = catalog_service(service.slug)
    plan = find_plan(service.slug, plan_code)
    if entry is None or plan is None:
        raise HTTPException(status_code=422, detail="ACCOUNT_PLAN_UNAVAILABLE")
    if months not in plan.periods:
        raise HTTPException(status_code=422, detail="ACCOUNT_PERIOD_UNAVAILABLE")
    if delivery not in entry.deliveries:
        raise HTTPException(status_code=422, detail="ACCOUNT_DELIVERY_UNAVAILABLE")
    return listing_title(entry, plan, months, delivery)


def _require_username(user: User) -> None:
    if not user.username:
        raise HTTPException(status_code=409, detail="TELEGRAM_USERNAME_REQUIRED")


def _expire_pending_requests(db: Session, listing_id: UUID, *, message: str) -> int:
    now = utcnow()
    requests = list(
        db.scalars(
            select(MarketplaceAccountRequest)
            .where(MarketplaceAccountRequest.listing_id == listing_id)
            .where(MarketplaceAccountRequest.status == "pending")
            .with_for_update()
        ).all()
    )
    for request in requests:
        request.status = "expired"
        request.decided_at = now
        enqueue_notification(
            db,
            recipient_user_id=request.buyer_user_id,
            event_type="account_request_expired",
            payload={
                "listing_id": str(listing_id),
                "request_id": str(request.id),
                "message": message,
            },
        )
    return len(requests)


def _effective_recreate_published_at(
    db: Session,
    user: User,
    service_id: UUID,
    *,
    plan_code: str,
    period_months: int,
    delivery: str,
    now,
):
    """Prevent free top-bumping by archiving and recreating within the cooldown."""
    cooldown_hours = settings.marketplace_recreate_cooldown_hours
    if cooldown_hours <= 0 or user.has_active_pro:
        return now
    cutoff = now - timedelta(hours=cooldown_hours)
    recent_prev = db.scalar(
        select(MarketplaceAccountListing.published_at)
        .where(MarketplaceAccountListing.seller_user_id == user.id)
        .where(MarketplaceAccountListing.service_id == service_id)
        .where(MarketplaceAccountListing.plan_code == plan_code)
        .where(MarketplaceAccountListing.period_months == period_months)
        .where(MarketplaceAccountListing.delivery == delivery)
        .where(MarketplaceAccountListing.status.in_({"archived", "expired"}))
        .where(MarketplaceAccountListing.updated_at >= cutoff)
        .order_by(MarketplaceAccountListing.updated_at.desc())
        .limit(1)
    )
    if recent_prev is None:
        return now
    prev_utc = as_utc(recent_prev)
    return prev_utc if prev_utc < now else now


def _ensure_no_duplicate_terms(
    db: Session,
    seller_user_id: UUID,
    service_id: UUID,
    *,
    plan_code: str,
    period_months: int,
    delivery: str,
    exclude_listing_id: UUID | None = None,
) -> None:
    stmt = (
        select(MarketplaceAccountListing.id)
        .where(MarketplaceAccountListing.seller_user_id == seller_user_id)
        .where(MarketplaceAccountListing.service_id == service_id)
        .where(MarketplaceAccountListing.plan_code == plan_code)
        .where(MarketplaceAccountListing.period_months == period_months)
        .where(MarketplaceAccountListing.delivery == delivery)
        .where(MarketplaceAccountListing.status.in_({"active", "paused", "expired"}))
    )
    if exclude_listing_id is not None:
        stmt = stmt.where(MarketplaceAccountListing.id != exclude_listing_id)
    if db.scalar(stmt) is not None:
        raise HTTPException(status_code=409, detail="ACCOUNT_LISTING_DUPLICATE_EXISTS")


def _ensure_active_listings_limit(db: Session, seller_user_id: UUID) -> None:
    active_count = (
        db.scalar(
            select(func.count(MarketplaceAccountListing.id))
            .where(MarketplaceAccountListing.seller_user_id == seller_user_id)
            .where(MarketplaceAccountListing.status.in_({"active", "paused"}))
        )
        or 0
    )
    if active_count >= settings.marketplace_account_max_active_listings_per_seller:
        raise HTTPException(
            status_code=409,
            detail="ACCOUNT_LISTINGS_LIMIT_REACHED",
        )


__all__ = [
    "archive_account_listing",
    "create_account_listing",
    "pause_account_listing",
    "renew_account_listing",
    "resume_account_listing",
    "update_account_listing",
]
