"""use direct user-facing wording in GB operator transfer rules

Revision ID: 20261111_0042
Revises: 20261111_0041
Create Date: 2026-11-11
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "20261111_0042"
down_revision = "20261111_0041"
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
            "Комиссия оператора списывается с вас: 0 ₸ на большинстве "
            "тарифов, 200 ₸ на части — поэтому минимум 3 ГБ."
        ),
        "conditions": (
            "Только между номерами Tele2, одному получателю до 50 ГБ в месяц. "
            "У вас должен остаться минимум 1 ГБ; продлить полученные ГБ на 7 "
            "дней можно за 290 ₸."
        ),
    },
    {
        "slug": "beeline",
        "fee_note": (
            "Комиссия оператора списывается с вас: 0 ₸ на «Мега за 7999+» "
            "и «ЭкстраSIM», 99 ₸ на части других тарифов."
        ),
        "conditions": (
            "Отправляйте через приложение Janymda на тарифе с кнопкой "
            "«Дари Гиги». У вас должно остаться от 500 МБ. Услуга работает до "
            "10.12.2026."
        ),
    },
    {
        "slug": "activ",
        "fee_note": (
            "Комиссия оператора списывается с вас: 0 ₸ на тарифах "
            "«Лучше», 90 ₸ за 1 ГБ на остальных."
        ),
        "conditions": (
            "Только на номера activ и Kcell, до 20 ГБ за раз. У вас "
            "должно остаться от 500 МБ; с семейных тарифов передавать нельзя."
        ),
    },
)

OLD_COPY = (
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
