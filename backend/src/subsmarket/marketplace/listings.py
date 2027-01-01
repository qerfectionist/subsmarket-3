from __future__ import annotations

from datetime import timedelta
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from subsmarket.core.config import settings
from subsmarket.core.content_guard import validate_no_offplatform_contacts
from subsmarket.core.database import utcnow
from subsmarket.core.idempotency import claim_idempotency, complete_idempotency
from subsmarket.identity.models import User
from subsmarket.marketplace.models import (
    MarketplaceListing,
    MarketplaceListingRequest,
    MarketplaceOperator,
)
from subsmarket.marketplace.operators import operator_is_open, operator_open_clause
from subsmarket.marketplace.queries import to_listing_out
from subsmarket.marketplace.schemas import (
    MarketplaceListingCreate,
    MarketplaceListingOut,
    MarketplaceListingUpdate,
)
from subsmarket.marketplace.time import as_utc
from subsmarket.notifications.service import enqueue_notification


def create_marketplace_listing(
    db: Session,
    user: User,
    data: MarketplaceListingCreate,
    *,
    idempotency_key: str | None = None,
) -> MarketplaceListingOut:
    _require_username(user)
    claim = claim_idempotency(
        db,
        user_id=user.id,
        operation="marketplace_listing.create",
        idempotency_key=idempotency_key,
        payload=data.model_dump(mode="json"),
        resource_type="marketplace_listing",
    )
    if claim.is_replay:
        replayed = _get_listing(db, claim.resource_id)
        return to_listing_out(replayed, user.id)

    operator = _get_active_operator(db, data.operator_slug)
    is_bundle = data.sale_mode == "bundle"
    _check_max_gb(operator, data.max_gb, is_bundle=is_bundle)
    if is_bundle:
        if data.bundle_price_kzt is None or data.max_gb is None:
            raise HTTPException(
                status_code=422, detail="MARKETPLACE_BUNDLE_PRICE_REQUIRED"
            )
        bundle_price_kzt: int | None = data.bundle_price_kzt
        price_per_gb_kzt = _effective_bundle_unit_price(bundle_price_kzt, data.max_gb)
    else:
        if data.price_per_gb_kzt is None:
            raise HTTPException(status_code=422, detail="MARKETPLACE_PRICE_REQUIRED")
        bundle_price_kzt = None
        price_per_gb_kzt = data.price_per_gb_kzt

    _ensure_operator_listing_rules(
        db,
        user.id,
        operator.id,
        sale_mode=data.sale_mode,
        max_gb=data.max_gb,
    )
    now = utcnow()
    published_at = _effective_recreate_published_at(
        db,
        user,
        operator.id,
        sale_mode=data.sale_mode,
        max_gb=data.max_gb,
        now=now,
    )
    listing = MarketplaceListing(
        seller_user_id=user.id,
        listing_type="mobile_data",
        operator_id=operator.id,
        sale_mode=data.sale_mode,
        price_per_gb_kzt=price_per_gb_kzt,
        bundle_price_kzt=bundle_price_kzt,
        max_gb=data.max_gb,
        description=_normalize_description(data.description),
        status="active",
        expires_at=now + timedelta(days=settings.marketplace_listing_days),
        published_at=published_at,
    )
    listing.seller = user
    listing.operator = operator
    try:
        with db.begin_nested():
            db.add(listing)
            db.flush()
    except IntegrityError as exc:
        detail = (
            "MARKETPLACE_OPERATOR_BUNDLE_EXISTS"
            if is_bundle
            else "MARKETPLACE_OPERATOR_PER_GB_EXISTS"
        )
        raise HTTPException(status_code=409, detail=detail) from exc
    complete_idempotency(
        claim,
        resource_type="marketplace_listing",
        resource_id=listing.id,
    )
    return to_listing_out(listing, user.id)


def update_marketplace_listing(
    db: Session,
    user: User,
    listing_id: UUID,
    data: MarketplaceListingUpdate,
    *,
    idempotency_key: str | None = None,
) -> MarketplaceListingOut:
    claim = claim_idempotency(
        db,
        user_id=user.id,
        operation="marketplace_listing.update",
        idempotency_key=idempotency_key,
        payload={
            "listing_id": str(listing_id),
            **data.model_dump(mode="json", exclude_unset=True),
        },
        resource_type="marketplace_listing",
    )
    if claim.is_replay:
        return to_listing_out(_get_listing(db, claim.resource_id), user.id)

    listing = _get_owned_listing_for_update(db, user.id, listing_id)
    if listing.status not in {"active", "paused", "expired"}:
        raise HTTPException(status_code=409, detail="MARKETPLACE_LISTING_NOT_EDITABLE")

    if "operator_slug" in data.model_fields_set:
        if data.operator_slug is None:
            raise HTTPException(status_code=422, detail="MARKETPLACE_OPERATOR_REQUIRED")
        operator = _get_active_operator(db, data.operator_slug)
        if operator.id != listing.operator_id:
            raise HTTPException(
                status_code=409,
                detail="MARKETPLACE_LISTING_OPERATOR_IMMUTABLE",
            )
    else:
        operator = listing.operator

    if "sale_mode" in data.model_fields_set and data.sale_mode != listing.sale_mode:
        raise HTTPException(
            status_code=409, detail="MARKETPLACE_LISTING_SALE_MODE_IMMUTABLE"
        )

    is_bundle = listing.sale_mode == "bundle"
    if is_bundle:
        if "max_gb" in data.model_fields_set and data.max_gb != listing.max_gb:
            raise HTTPException(
                status_code=409, detail="MARKETPLACE_BUNDLE_AMOUNT_IMMUTABLE"
            )
        if "bundle_price_kzt" in data.model_fields_set:
            if data.bundle_price_kzt is None:
                raise HTTPException(
                    status_code=422, detail="MARKETPLACE_BUNDLE_PRICE_REQUIRED"
                )
        elif (
            "price_per_gb_kzt" in data.model_fields_set
            and data.price_per_gb_kzt != listing.price_per_gb_kzt
        ):
            raise HTTPException(
                status_code=422, detail="MARKETPLACE_BUNDLE_PRICE_REQUIRED"
            )
    else:
        if (
            "bundle_price_kzt" in data.model_fields_set
            and data.bundle_price_kzt is not None
        ):
            raise HTTPException(
                status_code=422, detail="MARKETPLACE_BUNDLE_PRICE_FORBIDDEN"
            )
        if "price_per_gb_kzt" in data.model_fields_set:
            if data.price_per_gb_kzt is None:
                raise HTTPException(
                    status_code=422, detail="MARKETPLACE_PRICE_REQUIRED"
                )
        if "max_gb" in data.model_fields_set:
            if listing.max_gb is not None and (
                data.max_gb is None or data.max_gb > listing.max_gb
            ):
                raise HTTPException(
                    status_code=409, detail="MARKETPLACE_MAX_GB_INCREASE_FORBIDDEN"
                )
            _check_max_gb(operator, data.max_gb)

    try:
        with db.begin_nested():
            listing.operator_id = operator.id
            listing.operator = operator
            if is_bundle:
                if (
                    "bundle_price_kzt" in data.model_fields_set
                    and data.bundle_price_kzt is not None
                    and listing.max_gb is not None
                ):
                    listing.bundle_price_kzt = data.bundle_price_kzt
                    listing.price_per_gb_kzt = _effective_bundle_unit_price(
                        data.bundle_price_kzt,
                        listing.max_gb,
                    )
            else:
                if (
                    "price_per_gb_kzt" in data.model_fields_set
                    and data.price_per_gb_kzt is not None
                ):
                    listing.price_per_gb_kzt = data.price_per_gb_kzt
                if "max_gb" in data.model_fields_set:
                    listing.max_gb = data.max_gb
            if "description" in data.model_fields_set:
                listing.description = _normalize_description(data.description)
            now = utcnow()
            listing.updated_at = now
            db.flush()
    except IntegrityError as exc:
        detail = (
            "MARKETPLACE_OPERATOR_BUNDLE_EXISTS"
            if is_bundle
            else "MARKETPLACE_OPERATOR_PER_GB_EXISTS"
        )
        raise HTTPException(status_code=409, detail=detail) from exc
    complete_idempotency(
        claim,
        resource_type="marketplace_listing",
        resource_id=listing.id,
    )
    return to_listing_out(listing, user.id)


def pause_marketplace_listing(
    db: Session,
    user: User,
    listing_id: UUID,
    *,
    idempotency_key: str | None = None,
) -> MarketplaceListingOut:
    return _set_listing_status(
        db,
        user,
        listing_id,
        operation="marketplace_listing.pause",
        allowed={"active"},
        target="paused",
        idempotency_key=idempotency_key,
    )


def resume_marketplace_listing(
    db: Session,
    user: User,
    listing_id: UUID,
    *,
    idempotency_key: str | None = None,
) -> MarketplaceListingOut:
    return _set_listing_status(
        db,
        user,
        listing_id,
        operation="marketplace_listing.resume",
        allowed={"paused"},
        target="active",
        idempotency_key=idempotency_key,
        require_unexpired=True,
    )


def renew_marketplace_listing(
    db: Session,
    user: User,
    listing_id: UUID,
    *,
    idempotency_key: str | None = None,
) -> MarketplaceListingOut:
    claim = claim_idempotency(
        db,
        user_id=user.id,
        operation="marketplace_listing.renew",
        idempotency_key=idempotency_key,
        payload={"listing_id": str(listing_id)},
        resource_type="marketplace_listing",
    )
    if claim.is_replay:
        return to_listing_out(_get_listing(db, claim.resource_id), user.id)

    listing = _get_owned_listing_for_update(db, user.id, listing_id)
    if listing.status == "archived":
        raise HTTPException(status_code=409, detail="MARKETPLACE_LISTING_ARCHIVED")
    now = utcnow()
    if not operator_is_open(listing.operator):
        raise HTTPException(status_code=409, detail="MARKETPLACE_OPERATOR_UNAVAILABLE")
    renew_available_at = as_utc(listing.expires_at) - timedelta(
        days=settings.marketplace_listing_expiry_reminder_days
    )
    if listing.status != "expired" and now < renew_available_at:
        raise HTTPException(
            status_code=409,
            detail="MARKETPLACE_LISTING_RENEW_TOO_EARLY",
        )
    listing.expires_at = now + timedelta(days=settings.marketplace_listing_days)
    listing.published_at = now
    listing.expiry_reminder_sent_at = None
    if listing.status == "expired":
        listing.status = "active"
    listing.updated_at = now
    complete_idempotency(
        claim,
        resource_type="marketplace_listing",
        resource_id=listing.id,
    )
    db.flush()
    return to_listing_out(listing, user.id)


def archive_marketplace_listing(
    db: Session,
    user: User,
    listing_id: UUID,
    *,
    idempotency_key: str | None = None,
) -> MarketplaceListingOut:
    result = _set_listing_status(
        db,
        user,
        listing_id,
        operation="marketplace_listing.archive",
        allowed={"active", "paused", "expired"},
        target="archived",
        idempotency_key=idempotency_key,
    )
    _expire_pending_requests(db, listing_id, message="Объявление больше неактуально.")
    db.flush()
    return result


def _set_listing_status(
    db: Session,
    user: User,
    listing_id: UUID,
    *,
    operation: str,
    allowed: set[str],
    target: str,
    idempotency_key: str | None,
    require_unexpired: bool = False,
) -> MarketplaceListingOut:
    claim = claim_idempotency(
        db,
        user_id=user.id,
        operation=operation,
        idempotency_key=idempotency_key,
        payload={"listing_id": str(listing_id)},
        resource_type="marketplace_listing",
    )
    if claim.is_replay:
        return to_listing_out(_get_listing(db, claim.resource_id), user.id)

    listing = _get_owned_listing_for_update(db, user.id, listing_id)
    if target == "active" and not operator_is_open(listing.operator):
        raise HTTPException(status_code=409, detail="MARKETPLACE_OPERATOR_UNAVAILABLE")
    if require_unexpired and as_utc(listing.expires_at) <= utcnow():
        raise HTTPException(
            status_code=409, detail="MARKETPLACE_LISTING_RENEW_REQUIRED"
        )
    if listing.status == target:
        complete_idempotency(
            claim,
            resource_type="marketplace_listing",
            resource_id=listing.id,
        )
        return to_listing_out(listing, user.id)
    if listing.status not in allowed:
        raise HTTPException(
            status_code=409, detail="MARKETPLACE_LISTING_STATUS_CONFLICT"
        )
    listing.status = target
    now = utcnow()
    listing.updated_at = now
    complete_idempotency(
        claim,
        resource_type="marketplace_listing",
        resource_id=listing.id,
    )
    db.flush()
    return to_listing_out(listing, user.id)


def _get_listing(db: Session, listing_id: UUID | None) -> MarketplaceListing:
    if listing_id is None:
        raise RuntimeError("Marketplace listing id is missing")
    listing = db.scalar(
        select(MarketplaceListing)
        .options(
            joinedload(MarketplaceListing.operator),
            joinedload(MarketplaceListing.seller),
        )
        .where(MarketplaceListing.id == listing_id)
    )
    if listing is None:
        raise HTTPException(status_code=404, detail="MARKETPLACE_LISTING_NOT_FOUND")
    return listing


def _get_owned_listing_for_update(
    db: Session,
    user_id: UUID,
    listing_id: UUID,
) -> MarketplaceListing:
    listing = db.scalar(
        select(MarketplaceListing)
        .options(
            selectinload(MarketplaceListing.operator),
            selectinload(MarketplaceListing.seller),
        )
        .where(MarketplaceListing.id == listing_id)
        .with_for_update()
    )
    if listing is None:
        raise HTTPException(status_code=404, detail="MARKETPLACE_LISTING_NOT_FOUND")
    if listing.seller_user_id != user_id:
        raise HTTPException(
            status_code=403, detail="MARKETPLACE_LISTING_OWNER_REQUIRED"
        )
    return listing


def _get_active_operator(db: Session, slug: str) -> MarketplaceOperator:
    operator = db.scalar(
        select(MarketplaceOperator)
        .where(MarketplaceOperator.slug == slug)
        .where(operator_open_clause())
    )
    if operator is None:
        raise HTTPException(status_code=422, detail="MARKETPLACE_OPERATOR_UNAVAILABLE")
    return operator


def _ensure_operator_listing_rules(
    db: Session,
    seller_user_id: UUID,
    operator_id: UUID,
    *,
    sale_mode: str,
    max_gb: int | None,
) -> None:
    managed_statuses = {"active", "paused", "expired"}
    dup_stmt = (
        select(MarketplaceListing.id)
        .where(MarketplaceListing.seller_user_id == seller_user_id)
        .where(MarketplaceListing.operator_id == operator_id)
        .where(MarketplaceListing.status.in_(managed_statuses))
        .where(MarketplaceListing.sale_mode == sale_mode)
    )
    if sale_mode == "bundle":
        dup_stmt = dup_stmt.where(MarketplaceListing.max_gb == max_gb)
    if db.scalar(dup_stmt) is not None:
        detail = (
            "MARKETPLACE_OPERATOR_BUNDLE_EXISTS"
            if sale_mode == "bundle"
            else "MARKETPLACE_OPERATOR_PER_GB_EXISTS"
        )
        raise HTTPException(status_code=409, detail=detail)

    managed_count = (
        db.scalar(
            select(func.count(MarketplaceListing.id))
            .where(MarketplaceListing.seller_user_id == seller_user_id)
            .where(MarketplaceListing.operator_id == operator_id)
            .where(MarketplaceListing.status.in_(managed_statuses))
        )
        or 0
    )
    if managed_count >= settings.marketplace_gb_max_active_listings_per_operator:
        raise HTTPException(
            status_code=409,
            detail="MARKETPLACE_OPERATOR_LISTINGS_LIMIT_REACHED",
        )


def _effective_bundle_unit_price(bundle_price_kzt: int, max_gb: int) -> int:
    """Compute rounded per-GB price for sorting and market price insight."""
    unit = (Decimal(bundle_price_kzt) / Decimal(max_gb)).quantize(
        Decimal("1"),
        rounding=ROUND_HALF_UP,
    )
    return max(1, int(unit))


def _check_max_gb(
    operator: MarketplaceOperator,
    max_gb: int | None,
    *,
    is_bundle: bool = False,
) -> None:
    """The seller's maximum must fit at least one order the operator allows."""
    if is_bundle and max_gb is None:
        raise HTTPException(
            status_code=422, detail="MARKETPLACE_BUNDLE_AMOUNT_REQUIRED"
        )
    if max_gb is None:
        return
    if operator.min_lot_gb is not None and max_gb < operator.min_lot_gb:
        raise HTTPException(
            status_code=422, detail="MARKETPLACE_MAX_BELOW_OPERATOR_MINIMUM"
        )
    if is_bundle:
        if operator.max_lot_gb is not None and max_gb > operator.max_lot_gb:
            raise HTTPException(
                status_code=422, detail="MARKETPLACE_AMOUNT_ABOVE_MAXIMUM"
            )
        if (
            operator.amount_step_gb is not None
            and max_gb % operator.amount_step_gb != 0
        ):
            raise HTTPException(
                status_code=422, detail="MARKETPLACE_AMOUNT_INVALID_STEP"
            )


def _effective_recreate_published_at(
    db: Session,
    user: User,
    operator_id: UUID,
    *,
    sale_mode: str,
    max_gb: int | None,
    now,
):
    """Prevent free top-bumping by archiving and recreating within the cooldown."""
    cooldown_hours = settings.marketplace_recreate_cooldown_hours
    if cooldown_hours <= 0 or user.has_active_pro:
        return now
    cutoff = now - timedelta(hours=cooldown_hours)
    stmt = (
        select(MarketplaceListing.published_at)
        .where(MarketplaceListing.seller_user_id == user.id)
        .where(MarketplaceListing.operator_id == operator_id)
        .where(MarketplaceListing.sale_mode == sale_mode)
        .where(MarketplaceListing.status.in_({"archived", "expired"}))
        .where(MarketplaceListing.updated_at >= cutoff)
        .order_by(MarketplaceListing.updated_at.desc())
        .limit(1)
    )
    if sale_mode == "bundle":
        stmt = stmt.where(MarketplaceListing.max_gb == max_gb)
    recent_prev = db.scalar(stmt)
    if recent_prev is None:
        return now
    prev_utc = as_utc(recent_prev)
    return prev_utc if prev_utc < now else now


def _normalize_description(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    if not normalized:
        return None
    validate_no_offplatform_contacts(normalized)
    return normalized


def _require_username(user: User) -> None:
    if not user.username:
        raise HTTPException(status_code=409, detail="TELEGRAM_USERNAME_REQUIRED")


def _expire_pending_requests(db: Session, listing_id: UUID, *, message: str) -> int:
    now = utcnow()
    pending = list(
        db.scalars(
            select(MarketplaceListingRequest)
            .where(MarketplaceListingRequest.listing_id == listing_id)
            .where(MarketplaceListingRequest.status == "pending")
            .with_for_update()
        ).all()
    )
    for request in pending:
        request.status = "expired"
        request.decided_at = now
        enqueue_notification(
            db,
            recipient_user_id=request.buyer_user_id,
            event_type="marketplace_request_expired",
            payload={
                "listing_id": str(listing_id),
                "request_id": str(request.id),
                "message": message,
            },
        )
    return len(pending)


__all__ = [
    "archive_marketplace_listing",
    "create_marketplace_listing",
    "pause_marketplace_listing",
    "renew_marketplace_listing",
    "resume_marketplace_listing",
    "update_marketplace_listing",
]
