from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from subsmarket.catalog.models import FamilyService
from subsmarket.core.database import SessionLocal, kz_today
from subsmarket.dev.seed_incoming_cards import _next_date_for_day
from subsmarket.families.creation import create_family
from subsmarket.families.models import Family
from subsmarket.families.schemas import FamilyCreate
from subsmarket.identity.models import User
from subsmarket.identity.schemas import TelegramUserData
from subsmarket.identity.service import upsert_user
from subsmarket.marketplace.account_listings import create_account_listing
from subsmarket.marketplace.account_models import (
    MarketplaceAccountListing,
    MarketplaceAccountService,
)
from subsmarket.marketplace.account_schemas import AccountListingCreate
from subsmarket.marketplace.listings import create_marketplace_listing
from subsmarket.marketplace.models import MarketplaceListing, MarketplaceOperator
from subsmarket.marketplace.schemas import MarketplaceListingCreate

_FAMILY_SPECS = [
    (
        200010,
        "spotify-family",
        None,
        None,
        6,
        4500,
        15,
        "Доступ по приглашению в семейный план Spotify.",
        None,
    ),
    (
        200010,
        "youtube-premium",
        None,
        None,
        6,
        5400,
        10,
        "Чистый слот YouTube Premium + Music, без рекламы.",
        None,
    ),
    (
        200010,
        "icloud-plus-2tb",
        None,
        None,
        6,
        5400,
        22,
        "2 ТБ общего хранилища iCloud+, у каждого своя приватная папка.",
        "Перейти в другую семью Apple можно раз в год",
    ),
    (
        200002,
        "google-one",
        None,
        None,
        6,
        4200,
        14,
        "Google One 2 ТБ + Gemini, место свободно сразу.",
        None,
    ),
    (
        200002,
        "netflix-premium",
        None,
        None,
        5,
        6500,
        5,
        "Отдельный профиль 4K Ultra HD с PIN-кодом.",
        None,
    ),
    (
        200010,
        "beeline-family-tariff",
        "Премиум Семья х6",
        360,
        6,
        15000,
        18,
        "Общий пакет 360 ГБ, звонки по Казахстану и сервисы Beeline.",
        None,
    ),
    (
        200010,
        "activ-family-tariff",
        "Семейный +",
        100,
        5,
        11500,
        12,
        "Работает по всему Казахстану, добавляю сразу после заявки.",
        None,
    ),
    (
        200002,
        "altel-family-tariff",
        "Семья 4",
        80,
        4,
        9600,
        8,
        "Быстрый 4G/5G интернет на каждый номер в группе.",
        None,
    ),
    (
        200002,
        "tele2-family-tariff",
        "Выгоднее вместе 4",
        90,
        4,
        12000,
        24,
        "Подключаю в течение часа, без скрытых доплат.",
        None,
    ),
]

_GB_SPECS = [
    (
        200010,
        "tele2",
        "per_gb",
        170,
        None,
        20,
        "Перевожу сразу после подтверждения, от 3 ГБ.",
    ),
    (
        200010,
        "beeline",
        "per_gb",
        200,
        None,
        15,
        "Через Janymda, онлайн почти весь день.",
    ),
    (
        200010,
        "activ",
        "bundle",
        None,
        1400,
        10,
        "Пакет 10 ГБ на activ или Kcell.",
    ),
    (
        200002,
        "tele2",
        "bundle",
        None,
        1600,
        10,
        "Готовый пакет 10 ГБ на Tele2.",
    ),
    (
        200002,
        "beeline",
        "per_gb",
        220,
        None,
        8,
        "Быстрая отправка ГБ по номеру.",
    ),
    (
        200002,
        "activ",
        "per_gb",
        160,
        None,
        15,
        "Отправлю от 1 до 15 ГБ без задержек.",
    ),
]

_ACCOUNT_SPECS = [
    (200010, "chatgpt", "plus", 1, "own_account", 4200),
    (200010, "claude", "pro", 1, "own_account", 4800),
    (200010, "cursor", "pro", 1, "ready_account", 4900),
    (200010, "canva", "pro", 12, "own_account", 3200),
    (200010, "perplexity", "pro", 1, "own_account", 2900),
    (200002, "youtube-premium", "individual", 1, "own_account", 1100),
    (200002, "telegram-premium", "subscription", 12, "own_account", 5900),
    (200002, "spotify", "premium-individual", 3, "own_account", 2400),
    (200002, "netflix", "premium", 1, "ready_account", 2900),
    (200002, "discord-nitro", "nitro", 1, "own_account", 1800),
]


def _ensure_profiles(db: Session) -> dict[int, User]:
    profiles: dict[int, User] = {}
    specs = [
        (
            200010,
            "alihan_seller",
            "Alihan",
            "Делю семейные подписки, тарифы и лишние ГБ. Отвечаю быстро.",
            True,
        ),
        (
            200002,
            "demo_member",
            "Demo Member",
            "Делю семейные слоты и аккаунты. Всегда на связи.",
            False,
        ),
    ]
    for tg_id, username, first_name, bio, is_trusted in specs:
        user = upsert_user(
            db,
            TelegramUserData(
                telegram_user_id=tg_id,
                username=username,
                first_name=first_name,
            ),
        )
        changed = False
        if not user.bio:
            user.bio = bio
            changed = True
        if is_trusted and not user.is_trusted_organizer:
            user.is_trusted_organizer = True
            changed = True
        if changed:
            db.commit()
            db.refresh(user)
        profiles[tg_id] = user
    return profiles


def seed_market_showcase(db: Session | None = None) -> dict[str, int]:
    """Populate all 4 Market categories with another user's listings."""
    close_db = False
    if db is None:
        db = SessionLocal()
        close_db = True

    try:
        profiles = _ensure_profiles(db)
        today = kz_today()
        created = {"families": 0, "gb": 0, "accounts": 0}

        services = {
            item.slug: item
            for item in db.scalars(select(FamilyService)).all()
            if item.status == "active"
        }
        operators = {
            item.slug: item
            for item in db.scalars(select(MarketplaceOperator)).all()
            if item.is_active
        }
        acc_services = {
            item.slug: item
            for item in db.scalars(select(MarketplaceAccountService)).all()
            if item.is_active
        }

        for (
            tg_id,
            slug,
            plan_name,
            full_speed_gb,
            max_members,
            total_price_kzt,
            payment_day,
            description,
            owner_rules,
        ) in _FAMILY_SPECS:
            svc = services.get(slug)
            owner = profiles[tg_id]
            if not svc:
                continue
            existing = db.scalar(
                select(Family).where(
                    Family.owner_user_id == owner.id,
                    Family.service_id == svc.id,
                    Family.status == "active",
                )
            )
            if existing:
                if existing.plan_name == "Семейный Макс" and plan_name:
                    existing.plan_name = plan_name
                    existing.full_speed_gb = full_speed_gb
                    existing.max_members = max_members
                    existing.total_price_kzt = total_price_kzt
                    existing.member_share_kzt = total_price_kzt // max_members
                    existing.description = description
                continue
            create_family(
                db,
                owner,
                FamilyCreate(
                    service_id=svc.id,
                    plan_name=plan_name,
                    full_speed_gb=full_speed_gb,
                    period="monthly",
                    max_members=max_members,
                    total_price_kzt=total_price_kzt,
                    payment_day=payment_day,
                    next_payment_date=_next_date_for_day(today, payment_day),
                    description=description,
                    owner_rules=owner_rules,
                    payment_bank="kaspi",
                    payment_phone="+77075551010",
                    payment_recipient_name=owner.first_name or "Алихан",
                    is_search_visible=True,
                ),
                bypass_owner_limit=True,
            )
            created["families"] += 1

        for (
            tg_id,
            op_slug,
            sale_mode,
            price_per_gb,
            bundle_price,
            max_gb,
            description,
        ) in _GB_SPECS:
            op = operators.get(op_slug)
            seller = profiles[tg_id]
            if not op:
                continue
            exists = db.scalar(
                select(MarketplaceListing.id).where(
                    MarketplaceListing.seller_user_id == seller.id,
                    MarketplaceListing.operator_id == op.id,
                    MarketplaceListing.status.in_(("active", "paused", "expired")),
                )
            )
            if exists:
                continue
            create_marketplace_listing(
                db,
                seller,
                MarketplaceListingCreate(
                    operator_slug=op_slug,
                    sale_mode=sale_mode,
                    price_per_gb_kzt=price_per_gb,
                    bundle_price_kzt=bundle_price,
                    max_gb=max_gb,
                    description=description,
                ),
            )
            created["gb"] += 1

        for tg_id, svc_slug, plan_code, months, delivery, price_kzt in _ACCOUNT_SPECS:
            svc = acc_services.get(svc_slug)
            seller = profiles[tg_id]
            if not svc:
                continue
            exists = db.scalar(
                select(MarketplaceAccountListing.id).where(
                    MarketplaceAccountListing.seller_user_id == seller.id,
                    MarketplaceAccountListing.service_id == svc.id,
                    MarketplaceAccountListing.plan_code == plan_code,
                    MarketplaceAccountListing.status == "active",
                )
            )
            if exists:
                continue
            create_account_listing(
                db,
                seller,
                AccountListingCreate(
                    service_slug=svc_slug,
                    plan_code=plan_code,
                    period_months=months,
                    delivery=delivery,
                    price_kzt=price_kzt,
                ),
            )
            created["accounts"] += 1

        db.commit()
        return created
    finally:
        if close_db:
            db.close()


if __name__ == "__main__":
    result = seed_market_showcase()
    print("Seeded market showcase:", result)
