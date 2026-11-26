"""Official plans that can be sold in «Аккаунты».

Only plans the service itself sells, for the periods it sells them. Checked
28.10.2026 (docs/product-invariants.md, section 9). Services and names are
mirrored in migration 20261028_0038 for production databases.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

AccountDelivery = Literal["own_account", "ready_account"]

DELIVERIES: tuple[AccountDelivery, ...] = ("own_account", "ready_account")
PERIOD_MONTHS: tuple[int, ...] = (1, 3, 6, 12)

DELIVERY_TITLES: dict[str, str] = {
    "own_account": "на аккаунт покупателя",
    "ready_account": "готовый аккаунт",
}


@dataclass(frozen=True)
class AccountPlan:
    code: str
    name: str
    periods: tuple[int, ...]
    full_name: str | None = None


@dataclass(frozen=True)
class AccountCatalogService:
    slug: str
    name: str
    plans: tuple[AccountPlan, ...]
    deliveries: tuple[AccountDelivery, ...] = DELIVERIES
    keywords: tuple[str, ...] = field(default_factory=tuple)


MONTH = (1,)
YEAR = (12,)
MONTH_OR_YEAR = (1, 12)
MONTH_3_YEAR = (1, 3, 12)
MONTH_6_YEAR = (1, 6, 12)
QUARTER_HALF_YEAR = (3, 6, 12)
ALL_PERIODS = (1, 3, 6, 12)

_P = AccountPlan
_S = AccountCatalogService

ACCOUNT_CATALOG: tuple[AccountCatalogService, ...] = (
    _S(
        "chatgpt",
        "ChatGPT",
        (
            _P("go", "Go", MONTH_3_YEAR),
            _P("plus", "Plus", MONTH_3_YEAR),
            _P("pro-100", "Pro 100", MONTH_3_YEAR),
            _P("pro-200", "Pro 200", MONTH_3_YEAR),
            _P("pro-500", "Pro 500", MONTH_3_YEAR),
            _P("business", "Business", MONTH_3_YEAR, "ChatGPT Business"),
        ),
        keywords=("чат", "чатгпт", "gpt", "openai", "sora", "codex", "ии", "ai"),
    ),
    _S(
        "claude",
        "Claude",
        (
            _P("pro", "Pro", MONTH_OR_YEAR),
            _P("max-5x", "Max 5x", MONTH),
            _P("max-20x", "Max 20x", MONTH),
        ),
        keywords=("клод", "anthropic", "ии", "ai"),
    ),
    _S(
        "gemini",
        "Gemini",
        (
            _P("ai-plus", "AI Plus", MONTH_3_YEAR, "Google AI Plus"),
            _P("ai-pro", "AI Pro", MONTH_3_YEAR, "Google AI Pro"),
            _P("ai-ultra", "AI Ultra", MONTH_3_YEAR, "Google AI Ultra"),
        ),
        keywords=("джемини", "гемини", "google", "гугл", "veo", "veo 3", "ии", "ai"),
    ),
    _S(
        "grok",
        "Grok",
        (
            _P("supergrok-lite", "SuperGrok Lite", MONTH, "SuperGrok Lite"),
            _P("supergrok", "SuperGrok", MONTH_3_YEAR, "SuperGrok"),
            _P("supergrok-heavy", "SuperGrok Heavy", MONTH, "SuperGrok Heavy"),
            _P("x-premium", "X Premium", MONTH_OR_YEAR, "X Premium"),
            _P("x-premium-plus", "X Premium+", MONTH_OR_YEAR, "X Premium+"),
        ),
        keywords=("грок", "x", "twitter", "твиттер", "ии", "ai"),
    ),
    _S(
        "perplexity",
        "Perplexity",
        (_P("pro", "Pro", MONTH_3_YEAR), _P("max", "Max", MONTH)),
        keywords=("перплексити", "поиск", "ии", "ai"),
    ),
    _S(
        "canva",
        "Canva",
        (_P("pro", "Pro", MONTH_3_YEAR), _P("business", "Business", MONTH_OR_YEAR)),
        keywords=("канва", "дизайн"),
    ),
    _S(
        "capcut",
        "CapCut",
        (
            _P("pro", "Pro", MONTH_3_YEAR),
            _P("teams", "Teams", MONTH_OR_YEAR, "CapCut Teams"),
        ),
        keywords=("капкут", "монтаж", "видео"),
    ),
    _S(
        "telegram-premium",
        "Telegram Premium",
        (
            _P("subscription", "Подписка", MONTH_OR_YEAR, "Telegram Premium"),
            _P("gift", "Подарок", QUARTER_HALF_YEAR, "Telegram Premium в подарок"),
        ),
        deliveries=("own_account",),
        keywords=("телеграм", "телеграмм", "тг", "премиум"),
    ),
    _S(
        "spotify",
        "Spotify",
        (
            _P(
                "premium-individual",
                "Premium Individual",
                ALL_PERIODS,
                "Spotify Premium",
            ),
        ),
        keywords=("спотифай", "музыка"),
    ),
    _S(
        "youtube-premium",
        "YouTube Premium",
        (_P("individual", "Личный", ALL_PERIODS, "YouTube Premium"),),
        keywords=("ютуб", "ютюб", "видео", "музыка"),
    ),
    _S(
        "discord-nitro",
        "Discord Nitro",
        (
            _P("nitro", "Nitro", MONTH_3_YEAR, "Discord Nitro"),
            _P("nitro-basic", "Nitro Basic", MONTH_3_YEAR, "Discord Nitro Basic"),
        ),
        keywords=("дискорд", "нитро"),
    ),
    _S(
        "yandex-plus",
        "Яндекс Плюс",
        (_P("plus", "Плюс", QUARTER_HALF_YEAR, "Яндекс Плюс"),),
        deliveries=("own_account",),
        keywords=("яндекс", "кинопоиск", "музыка", "плюс", "yandex"),
    ),
    _S(
        "netflix",
        "Netflix",
        (
            _P("standard", "Standard", MONTH_3_YEAR),
            _P("premium", "Premium 4K", MONTH_3_YEAR),
        ),
        keywords=("нетфликс", "кино", "сериалы"),
    ),
    _S(
        "hbo-max",
        "HBO Max",
        (
            _P("standard", "Standard", MONTH_OR_YEAR),
            _P("premium", "Premium 4K", MONTH_OR_YEAR),
        ),
        keywords=("хбо", "макс", "hbo", "max", "кино"),
    ),
    _S(
        "duolingo",
        "Duolingo",
        (
            _P("super", "Super", YEAR),
            _P("max", "Max", YEAR),
            _P("family", "Family", YEAR),
        ),
        deliveries=("own_account",),
        keywords=("дуолинго", "языки", "английский"),
    ),
    _S(
        "tinder",
        "Tinder",
        (
            _P("plus", "Plus", MONTH_6_YEAR),
            _P("gold", "Gold", MONTH_6_YEAR),
            _P("platinum", "Platinum", MONTH_6_YEAR),
        ),
        deliveries=("own_account",),
        keywords=("тиндер", "знакомства"),
    ),
    _S(
        "microsoft-365",
        "Microsoft 365",
        (_P("personal", "Personal", YEAR), _P("family", "Family", YEAR)),
        keywords=("майкрософт", "офис", "office", "word", "excel", "365"),
    ),
    _S(
        "megogo",
        "Megogo",
        (
            _P("optimal", "Оптимальная", QUARTER_HALF_YEAR),
            _P("maximal", "Максимальная", QUARTER_HALF_YEAR),
        ),
        deliveries=("own_account",),
        keywords=("мегого", "кино", "тв"),
    ),
    _S(
        "cursor",
        "Cursor",
        (
            _P("pro", "Pro", MONTH_OR_YEAR),
            _P("pro-plus", "Pro+", MONTH_OR_YEAR),
            _P("ultra", "Ultra", MONTH_OR_YEAR),
        ),
        keywords=("курсор", "код", "ии", "ai", "ide"),
    ),
    _S(
        "higgsfield",
        "Higgsfield",
        (_P("ultimate", "Ultimate", MONTH), _P("creator", "Creator", MONTH)),
        keywords=("хиггсфилд", "видео", "ии", "ai"),
    ),
    _S(
        "heygen",
        "HeyGen",
        (_P("creator", "Creator", MONTH_OR_YEAR),),
        keywords=("хейген", "аватар", "видео", "ии", "ai"),
    ),
    _S(
        "adobe-cc",
        "Adobe CC",
        (
            _P("all-apps", "All Apps", MONTH_OR_YEAR, "Adobe Creative Cloud All Apps"),
            _P("photoshop", "Photoshop", MONTH_OR_YEAR, "Adobe Photoshop"),
            _P("acrobat-pro", "Acrobat Pro", MONTH_OR_YEAR, "Adobe Acrobat Pro"),
        ),
        keywords=("адоб", "фотошоп", "adobe", "photoshop", "lightroom", "дизайн"),
    ),
    _S(
        "ivi",
        "Иви",
        (
            _P("ivi", "Иви", QUARTER_HALF_YEAR, "Подписка Иви"),
            _P("amediateka", "Иви + Amediateka", (3, 12), "Иви + Amediateka"),
        ),
        keywords=("иви", "ivi", "кино", "сериалы"),
    ),
    _S(
        "vpn",
        "VPN",
        (
            _P("nordvpn", "NordVPN", ALL_PERIODS, "NordVPN"),
            _P("adguard", "AdGuard VPN", ALL_PERIODS, "AdGuard VPN"),
            _P("kaspersky", "Kaspersky VPN", ALL_PERIODS, "Kaspersky VPN"),
        ),
        keywords=(
            "впн",
            "vpn",
            "nordvpn",
            "норд",
            "adguard",
            "адгард",
            "kaspersky",
            "касперский",
        ),
    ),
    _S(
        "github",
        "GitHub",
        (
            _P("copilot-pro", "Copilot Pro", MONTH_OR_YEAR, "GitHub Copilot Pro"),
            _P("student-pack", "Student Pack", YEAR, "GitHub Student Developer Pack"),
        ),
        keywords=("гитхаб", "копилот", "copilot", "student", "код"),
    ),
    _S(
        "midjourney",
        "Midjourney",
        (
            _P("basic", "Basic", MONTH_OR_YEAR),
            _P("standard", "Standard", MONTH_OR_YEAR),
            _P("pro", "Pro", MONTH_OR_YEAR),
        ),
        keywords=("миджорни", "картинки", "арт", "ии", "ai"),
    ),
    _S(
        "minecraft",
        "Minecraft",
        (_P("java-bedrock", "Java & Bedrock", YEAR, "Minecraft Java & Bedrock"),),
        keywords=("майнкрафт", "игры", "java", "bedrock"),
    ),
    _S(
        "ps-plus",
        "PS Plus",
        (
            _P("essential", "Essential", MONTH_3_YEAR, "PS Plus Essential"),
            _P("extra", "Extra", MONTH_3_YEAR, "PS Plus Extra"),
            _P("deluxe", "Deluxe", MONTH_3_YEAR, "PS Plus Deluxe"),
        ),
        keywords=("плейстейшен", "пс плюс", "ps+", "ps plus", "psn", "игры"),
    ),
    _S(
        "coursera",
        "Coursera",
        (_P("plus", "Plus", MONTH_OR_YEAR, "Coursera Plus"),),
        deliveries=("own_account",),
        keywords=("курсера", "coursera", "курсы", "учеба", "образование"),
    ),
    _S(
        "litres",
        "Литрес",
        (_P("subscription", "Подписка", MONTH_3_YEAR, "Литрес Подписка"),),
        deliveries=("own_account",),
        keywords=("литрес", "книги", "аудиокниги", "litres"),
    ),
)

_BY_SLUG = {service.slug: service for service in ACCOUNT_CATALOG}


def catalog_service(slug: str) -> AccountCatalogService | None:
    return _BY_SLUG.get(slug)


def find_plan(slug: str, plan_code: str) -> AccountPlan | None:
    service = catalog_service(slug)
    if service is None:
        return None
    return next((plan for plan in service.plans if plan.code == plan_code), None)


def plan_full_name(service_name: str, plan: AccountPlan) -> str:
    return plan.full_name or f"{service_name} {plan.name}"


def period_title(months: int) -> str:
    if months == 12:
        return "1 год"
    mod10, mod100 = months % 10, months % 100
    if mod10 == 1 and mod100 != 11:
        word = "месяц"
    elif 2 <= mod10 <= 4 and not 12 <= mod100 <= 14:
        word = "месяца"
    else:
        word = "месяцев"
    return f"{months} {word}"


def listing_title(
    service: AccountCatalogService, plan: AccountPlan, months: int, delivery: str
) -> str:
    """«ChatGPT Plus · 1 месяц, на аккаунт покупателя»."""
    title = f"{plan_full_name(service.name, plan)} · {period_title(months)}"
    if len(service.deliveries) > 1:
        title = f"{title}, {DELIVERY_TITLES[delivery]}"
    return title


__all__ = [
    "ACCOUNT_CATALOG",
    "DELIVERIES",
    "DELIVERY_TITLES",
    "PERIOD_MONTHS",
    "AccountCatalogService",
    "AccountDelivery",
    "AccountPlan",
    "catalog_service",
    "find_plan",
    "listing_title",
    "period_title",
    "plan_full_name",
]
