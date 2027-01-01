# Subsmarket 3.0

Telegram Mini App и инфраструктура доверия для совместной оплаты цифровых
подписок и семейных тарифов мобильных операторов.

Проект собирается заново. Код из `subsmarket 2.0` не переносится целиком:
сначала из него выделены полезные продуктовые сценарии, доменные правила и
проверенные технические решения.

## Текущий статус

- Проведен аудит старого проекта.
- Утверждены продуктовые правила MVP.
- Основной домен называется `Family`; термин `Club` не используется.
- Family Engine покрывает семьи цифровых подписок и отдельный тип семей
  мобильных тарифов.
- Marketplace Engine покрывает объявления о продаже мобильных гигабайтов:
  публикацию на 7 дней, заявки, уведомления и переход в Telegram-чат.
- Продажа аккаунтов реализована отдельной вертикалью Marketplace Engine:
  публикация на 30 дней, несколько независимых заявок и переход в Telegram
  после принятия продавцом.

Документы:

- [Продуктовое видение](docs/product-vision.md)
- [Правила продукта](docs/product-invariants.md)
- [Монетизация и анти-абьюз](docs/monetization.md)
- [Дизайн-система](docs/design-system.md)
- [Архитектура](docs/architecture.md)
- [Спецификация MVP](docs/mvp-spec.md)
- [Доменная модель](docs/domain-model.md)
- [Схема БД](docs/database-schema.md)
- [API контракт](docs/api-contract.md)
- [Экраны Mini App](docs/mini-app-screens.md)
- [Telegram Mini App plan](docs/telegram-mini-app.md)
- [Долгий roadmap](docs/long-term-roadmap.md)
- [Каталог семейных подписок](docs/catalog.md)
- [Деплой и инфраструктура](docs/deployment.md)
- [Мониторинг и безопасность](docs/monitoring-and-security-setup.md)
- [Статус production](docs/production-cutover-status.md)
- [Чеклист релиза](docs/release-checklist.md)
- [Нагрузочное тестирование](docs/load-testing.md)
- [Локальный демо-поток](docs/local-demo-flow.md)
- [Среда разработки AI](docs/ai-coding-environment.md)
- [Резервное копирование и восстановление](docs/database-backup-and-restore.md)
- [Аудит старого проекта](docs/legacy-audit.md)

## Текущий охват системы

В текущей версии реализованы:

1. `Family Engine` — семьи цифровых подписок и семейные тарифы (`subscription` / `tariff`), 6-значные инвайты, `FamilyChat` (`telegram` / `whatsapp` / без чата), годовые семьи для `is_trusted_organizer` со скриншотом оплаты (`FamilyPaymentProof`) и модерацией в Telegram-боте (`mod_approve`/`mod_reject`, `/verify`).
2. `Identity / Trust` — публичные профили (`public_name`, `bio`), счётчик завершённых сделок и оценки `UserRating` (`1–5`).
3. `Marketplace Engine` — объявления ГБ (`per_gb` / `bundle`, лимиты `Tele2`, `Beeline`, `activ`) и аккаунтов (26 сервисов `account_catalog.py`), просмотры `views_count`.

По-прежнему отсутствуют платёжное посредничество/escrow, чеки ежемесячных переводов участников, арбитражные споры, веб-админка, `slot_config` и `slot_type`. Объявления ГБ и аккаунтов не хранят логины, пароли и банковские реквизиты.

## Локальный запуск

Требования:

- Python 3.12+
- Node.js 24+
- Docker для PostgreSQL

Первичная установка:

```powershell
python -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -c backend\constraints.txt -e "backend[dev]"
npm --prefix frontend install
```

После установки используйте ярлык `SubsMarket 3.0 - запуск` на рабочем столе.
Он сам запускает Docker Desktop, PostgreSQL, применяет миграции, ждёт `/ready`,
запускает backend и frontend и только потом открывает Mini App.

Из корня проекта полный стек также запускается командой:

```powershell
npm run dev
```

Команды проверки и разработки:

```powershell
npm run verify:agent   # Быстрая агентская проверка (< 1.5с)
npm run verify:fast    # Быстрая сборка/типы/линтер
npm run scout -- q     # Быстрый поиск по кодовой базе
npm run audit:ast      # AST-аудит и лимиты строк
npm run check:error-labels
npm run build
npm run test:ui
npm run backend:lint
npm run backend:compile
npm run backend:test
npm run scheduler:check
npm run check:diff
npm run check
```

PostgreSQL-only lock and schema-security tests. Start local Postgres first with
`docker compose up -d postgres`; the command below uses the local Docker URL by
default. Set `POSTGRES_TEST_DATABASE_URL` only when testing another database.

```powershell
npm run backend:test:postgres
```

Production backend smoke after deployment:

```powershell
$env:PRODUCTION_API_URL='https://<backend-domain>'
cd backend
.\.venv\Scripts\python -m subsmarket.ops.production_smoke
```

## Production infrastructure

- Frontend: Vercel.
- Backend API: Render web service.
- Database: Supabase PostgreSQL project `subsmarket-3`
  (`oulwqlysozrdhlhheflk`, `eu-central-1`).
- Background jobs: Cloudflare Worker `subsmarket-jobs-scheduler` с Cron Trigger
  каждые 5 минут. `.github/workflows/subsmarket-jobs.yml` остаётся резервным
  scheduler.

Production database state:

- Alembic version: проверять перед деплоем через `alembic current` и
  `alembic heads`.
- Catalog: 26 subscription services and 5 tariff services.
- Supabase public tables have RLS enabled with explicit deny policies for
  `anon` and `authenticated`; the Mini App never connects to Supabase directly.

По умолчанию dev-режим использует демо Telegram-пользователя из `.env.example`.
Исходный каталог остается `pending_verification`, но seed в dev-режиме может
активировать записи для локальной проверки через `DEMO_ACTIVATE_CATALOG=true`.
