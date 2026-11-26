"""Official GB transfer rules per operator, checked 27.10.2026.

Production data comes from migration 20261028_0037; this copy seeds
development and test databases. Update both when the rules change.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any

OPERATOR_RULES: list[dict[str, Any]] = [
    {
        "slug": "tele2",
        "name": "Tele2",
        "is_active": True,
        "min_lot_gb": Decimal("3.00"),
        "max_lot_gb": Decimal("50.00"),
        "amount_step_gb": Decimal("1.00"),
        "validity_days": 7,
        "fee_note": (
            "Комиссия оператора списывается с вас: 0 ₸ на большинстве "
            "тарифов, 200 ₸ на части — поэтому минимум 3 ГБ."
        ),
        "conditions": (
            "Только между номерами Tele2, одному получателю до 50 ГБ в месяц. "
            "У вас должен остаться минимум 1 ГБ; продлить полученные ГБ на 7 "
            "дней можно за 290 ₸."
        ),
        "source_url": "https://new.tele2.kz/new/transfer-resources",
        "available_until": None,
    },
    {
        "slug": "beeline",
        "name": "Beeline",
        "is_active": True,
        "min_lot_gb": Decimal("2.00"),
        "max_lot_gb": None,
        "amount_step_gb": Decimal("1.00"),
        "validity_days": 3,
        "fee_note": (
            "Комиссия оператора списывается с вас: 0 ₸ на «Мега за 7999+» "
            "и «ЭкстраSIM», 99 ₸ на части других тарифов."
        ),
        "conditions": (
            "Отправляйте через приложение Janymda на тарифе с кнопкой "
            "«Дари Гиги». У вас должно остаться от 500 МБ. Услуга работает до "
            "10.12.2026."
        ),
        "source_url": "https://beeline.kz/ru/products/services/dari-gigi",
        "available_until": date(2026, 12, 10),
    },
    {
        "slug": "activ",
        "name": "activ",
        "is_active": True,
        "min_lot_gb": Decimal("1.00"),
        "max_lot_gb": Decimal("20.00"),
        "amount_step_gb": Decimal("1.00"),
        "validity_days": 7,
        "fee_note": (
            "Комиссия оператора списывается с вас: 0 ₸ на тарифах "
            "«Лучше», 90 ₸ за 1 ГБ на остальных."
        ),
        "conditions": (
            "Только на номера activ и Kcell, до 20 ГБ за раз. У вас "
            "должно остаться от 500 МБ; с семейных тарифов передавать нельзя."
        ),
        "source_url": "https://activ.kz/gb-general",
        "available_until": None,
    },
    {
        "slug": "kcell",
        "name": "Kcell",
        "is_active": False,
        "conditions": "Передача ГБ такая же, как у activ: выбирайте activ.",
    },
    {
        "slug": "altel",
        "name": "Altel",
        "is_active": False,
        "conditions": "У Altel нет услуги передачи ГБ.",
    },
    {
        "slug": "izi",
        "name": "Izi",
        "is_active": False,
        "conditions": "У Izi нет услуги передачи ГБ.",
    },
]

OPERATOR_FIELDS = (
    "name",
    "is_active",
    "min_lot_gb",
    "max_lot_gb",
    "amount_step_gb",
    "validity_days",
    "fee_note",
    "conditions",
    "source_url",
    "available_until",
)
