"""clarify GB operator transfer rules and sender fee copy

Revision ID: 20261111_0041
Revises: 20261111_0040
Create Date: 2026-11-11
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "20261111_0041"
down_revision = "20261111_0040"
branch_labels = None
depends_on = None

OPERATORS_TABLE = sa.table(
    "marketplace_operators",
    sa.column("slug", sa.Text()),
    sa.column("fee_note", sa.Text()),
    sa.column("conditions", sa.Text()),
)

NEW_COPY = (
    {
        "slug": "tele2",
        "fee_note": (
            "Комиссия оператора за перевод для продавца: 0 ₸ на большинстве "
            "тарифов, 200 ₸ на части — поэтому минимум 3 ГБ."
        ),
        "conditions": (
            "Только между номерами Tele2, одному получателю до 50 ГБ в месяц. "
            "У продавца должен остаться 1 ГБ; продлить полученные ГБ на 7 дней "
            "у оператора — 290 ₸."
        ),
    },
    {
        "slug": "beeline",
        "fee_note": (
            "Комиссия оператора за перевод для продавца: 0 ₸ на «Мега за 7999+» "
            "и «ЭкстраSIM», 99 ₸ на части других тарифов."
        ),
        "conditions": (
            "Отправка через приложение Janymda на тарифах с кнопкой «Дари Гиги». "
            "У продавца должно остаться от 500 МБ. Услуга работает до 10.12.2026."
        ),
    },
    {
        "slug": "activ",
        "fee_note": (
            "Комиссия оператора за перевод для продавца: 0 ₸ на тарифах "
            "«Лучше», 90 ₸ за 1 ГБ на остальных."
        ),
        "conditions": (
            "Только на номера activ и Kcell, до 20 ГБ за раз. У продавца "
            "должно остаться от 500 МБ; с семейных тарифов отправлять нельзя."
        ),
    },
)

OLD_COPY = (
    {
        "slug": "tele2",
        "fee_note": (
            "Бесплатно на большинстве тарифов. На части тарифов 200 ₸ за перевод, "
            "поэтому минимум 3 ГБ."
        ),
        "conditions": (
            "Только Tele2 → Tele2. Одному получателю до 50 ГБ в месяц. "
            "У отправителя должен остаться 1 ГБ. Продлить ГБ на 7 дней — 290 ₸."
        ),
    },
    {
        "slug": "beeline",
        "fee_note": (
            "99 ₸ за отправку на части тарифов. Бесплатно на «Мега за 7999+» "
            "и «ЭкстраSIM»."
        ),
        "conditions": (
            "Только в приложении Janymda, на тарифах с кнопкой «Дари Гиги». "
            "У отправителя должно остаться не меньше 500 МБ. "
            "Услуга работает до 10.12.2026."
        ),
    },
    {
        "slug": "activ",
        "fee_note": "Бесплатно на тарифах «Лучше», на остальных 90 ₸ за 1 ГБ.",
        "conditions": (
            "Только на номера activ и Kcell, не больше 20 ГБ за раз. "
            "У отправителя должно остаться не меньше 500 МБ. "
            "С семейных тарифов передавать нельзя."
        ),
    },
)


def _apply_copy(rows: tuple[dict[str, str], ...]) -> None:
    for row in rows:
        op.execute(
            OPERATORS_TABLE.update()
            .where(OPERATORS_TABLE.c.slug == row["slug"])
            .values(fee_note=row["fee_note"], conditions=row["conditions"])
        )


def upgrade() -> None:
    _apply_copy(NEW_COPY)


def downgrade() -> None:
    _apply_copy(OLD_COPY)
