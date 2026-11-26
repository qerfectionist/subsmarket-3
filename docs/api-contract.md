# API контракт MVP

API строится вокруг команд Family Engine. Названия приведены как REST-черновик.
При реализации нужно сгенерировать OpenAPI и frontend-типы из backend-схем.

## Общие правила

- Все запросы идут от Telegram Mini App пользователя.
- Backend проверяет Telegram init data.
- Пользователь без Telegram username получает `USERNAME_REQUIRED`.
- Ошибки бизнес-правил возвращаются кодами, пригодными для UI.
- Платежные реквизиты возвращаются только после подтверждения доступа
  участником.

## System

- `GET /health` -> `{"status": "ok"}`.
- `GET /ready` -> `{"status": "ok", "database": "ok", "rate_limit": "local|redis|fallback"}` (или `503` при недоступной БД).

## Error codes

Канонический список актуальных кодов поддерживается на бэкенде и проверяется скриптом `npm run check:error-labels` против `frontend/src/labels/index.ts`. Ключевые доменные коды:

```text
TELEGRAM_USERNAME_REQUIRED
PROFILE_NOT_FOUND
SERVICE_NOT_ACTIVE
FAMILY_NOT_FOUND
FAMILY_NOT_JOINABLE
FAMILY_FULL
FAMILY_CLOSING
OWNER_ACTIVE_FAMILY_LIMIT_REACHED
MAX_MEMBERS_EXCEEDS_SERVICE_LIMIT
UNSUPPORTED_FAMILY_PERIOD
TARIFF_PLAN_NAME_REQUIRED
FULL_SPEED_ONLY_FOR_TARIFF
TRUSTED_ORGANIZER_REQUIRED
YEARLY_PAYMENT_PROOF_REQUIRED
PAYMENT_PROOF_ONLY_FOR_YEARLY_FAMILY
YEARLY_PAYMENT_DAY_LOCKED
YEARLY_FAMILY_RECRUITMENT_CLOSED
YEARLY_PREPAYMENT_LIMIT_REACHED
INVALID_FAMILY_INVITE_CODE
FAMILY_INVITE_NOT_FOUND
FAMILY_INVITE_INACTIVE
FAMILY_CHAT_NOT_CONNECTED
FAMILY_REQUEST_ALREADY_PENDING
FAMILY_REQUEST_FORBIDDEN
SELF_CANCEL_LIMIT_REACHED
SERVICE_ACTIVE_REQUEST_LIMIT_REACHED
TOTAL_ACTIVE_REQUESTS_LIMIT_REACHED
FAMILY_REQUEST_EXPIRED
FAMILY_REQUEST_NOT_PENDING
MEMBER_NOT_AWAITING_ACCESS
MEMBER_NOT_AWAITING_CONFIRMATION
MAX_ACCESS_ISSUES_REACHED
PAYMENT_NOT_REPORTABLE
FAMILY_PAYMENT_ALREADY_PAID
MODERATION_FORBIDDEN
MARKETPLACE_BUNDLE_PRICE_REQUIRED
ACCOUNT_PLAN_UNAVAILABLE
ACCOUNT_PERIOD_UNAVAILABLE
ACCOUNT_DELIVERY_UNAVAILABLE
ACCOUNT_PLAN_REQUIRED
FORBIDDEN
```

## Identity

### GET /api/me

Возвращает текущего пользователя.

Если username отсутствует:

```json
{
  "ok": false,
  "error": "USERNAME_REQUIRED",
  "message": "Создайте username в Telegram и снова откройте SubsMarket."
}
```

### PATCH /api/me/refresh-telegram-profile

Обновляет имя, username и фото из Telegram init data.

### Профиль и рейтинг

- `GET /api/me/profile` -> `PublicProfileOut` текущего пользователя.
- `PATCH /api/me/profile` (`ProfileBioUpdate`: `bio` до 140 символов) -> обновлённый `UserOut`.
- `GET /api/profiles/{public_name}` -> `PublicProfileOut` другого пользователя (`rating_avg`, `ratings_count`, `completed_deals_count`, активные предложения, доступные для оценки сделки).
- `POST /api/profiles/{public_name}/ratings` (`ProfileRatingCreate`: `deal_kind`, `deal_id`, `score` 1..5) -> обновлённый `PublicProfileOut`.

## Telegram Bot

### POST /api/telegram/webhook

Webhook endpoint для Telegram Bot API.

Headers:

- `X-Telegram-Bot-Api-Secret-Token` должен совпадать с
  `TELEGRAM_WEBHOOK_SECRET` в production.

Текущее поведение (`bot/service.py`):

- private `/start` отправляет короткое описание SubsMarket и кнопку Mini App;
- admin-команды `/verify` и `/unverify` (для `TELEGRAM_ADMIN_IDS`) управляют `is_trusted_organizer`;
- group `/start <connect_token>` и событие `migrate_to_chat_id` подключают/мигрируют групповой чат `FamilyChat`;
- inline callback `mod_approve:<family_id>` / `mod_reject:<family_id>` модерируют годовые семьи.

## Catalog

### GET /api/catalog/family-services

Public read-only catalog endpoint.

Query:

- `category`;
- `family_type=subscription|tariff`;
- `status=active`.

Возвращает проверенные сервисы для создания и поиска семей (`31` запись в `data/family-services.json`).

### POST /api/catalog/import-family-services

Protected internal/dev endpoint (`X-Internal-Job-Token` в production) для импорта `data/family-services.json` в таблицу `family_services`.

## Families

### GET /api/families

Персонализированный поиск семей. Требует Telegram-аутентификацию.

Query:

- `family_type=subscription|tariff`.
- `limit=1..100`, default `50`.
- `offset=0..100000`, default `0`.

Pagination rule: list endpoints use `limit + offset` and keep server-side
caps. Clients should request the next page only after receiving a full page.

Cursor pages are available for high-volume screens and should be preferred by
new clients. They return:

```json
{
  "items": [],
  "next_cursor": "opaque-token-or-null"
}
```

The cursor is an opaque bookmark. Clients must send it back unchanged as
`cursor=<value>` to fetch the next page.

Cursor endpoints:

- `GET /api/families/page`;
- `GET /api/families/me/page`;
- `GET /api/families/payments/me/page`;
- `GET /api/families/requests/me/page`;
- `GET /api/families/{family_id}/requests/page`;
- `GET /api/families/{family_id}/members/page`;
- `GET /api/families/members/{member_id}/payments/page`;
- `GET /api/families/{family_id}/audit-log/page`.

Backend исключает:

- закрытые семьи;
- заполненные семьи;
- собственные семьи пользователя;
- семьи, где пользователь уже является активным участником;
- семьи с активной заявкой пользователя;
- семьи, где владелец уже отказал этому кандидату;
- семьи, где нет свободных мест;
- семьи в статусе `closing`.

Search ordering prioritizes recently confirmed families first:

- `availability_confirmed_at desc`;
- `created_at desc`;
- `id desc`.

Owners can refresh this signal without changing capacity, price, or payments.

### POST /api/families

Header `Idempotency-Key` is supported and used by the Mini App. Repeating the
same key with the same body returns the originally created family. Reusing the
key with a different body returns `409 IDEMPOTENCY_KEY_REUSED`.

The Mini App also sends `Idempotency-Key` for critical state transitions:

- `POST /api/families/{family_id}/close`;
- `POST /api/families/members/{member_id}/access-provided`;
- `POST /api/families/members/{member_id}/access-confirmed`;
- `POST /api/families/members/{member_id}/remove`;
- `POST /api/families/payments/{payment_id}/report-paid`;
- `POST /api/families/payments/{payment_id}/confirm`.

A network retry with the same user, operation, target, and key returns the
original resource. The backend does not create duplicate payments,
notifications, removal timers, or family-closing windows.

Создать семью подписки или семью тарифа.

Body (`FamilyCreate`):

```json
{
  "service_id": "uuid",
  "plan_name": null,
  "full_speed_gb": null,
  "period": "monthly",
  "max_members": 6,
  "total_price_kzt": 3800,
  "payment_day": 15,
  "next_payment_date": "2026-07-18",
  "description": "Семья YouTube Premium",
  "owner_rules": "Оплата вовремя",
  "payment_bank": "kaspi",
  "payment_phone": "+77001234567",
  "payment_recipient_name": "Иван И.",
  "chat_kind": "telegram",
  "is_search_visible": true,
  "payment_proof_id": null
}
```

Response (`FamilyCreateResult`, `201`): `{ "family": FamilyOut, "invite": FamilyInviteOut }`.

Для `family_type=tariff` поле `plan_name` обязательно и опционально указывается `full_speed_gb`. Для подписки оба поля не задаются. `chat_kind` допускает `"telegram"`, `"whatsapp"` или `null` («Без чата»). Для `period=yearly` обязательны `is_trusted_organizer=true` и `payment_proof_id`.

Backend:

- проверяет сервис, период и правила тарифа/годовой семьи;
- проверяет лимит двух активных семей владельца (в dev обходится через `X-Dev-Pro-Mode: 1`);
- рассчитывает `member_share_kzt` и `rounding_delta_kzt`;
- создает `Family` (`active` для `monthly`, `pending_review` для `yearly`) и `FamilyInvite`;
- создает владельца как `FamilyMember(owner, active)` и опциональный `FamilyChat`;
- шифрует платежный номер и имя получателя.

### GET /api/families/{family_id}

Requires verified Telegram user auth (`?invite_code=` опционален для скрытых семей). Возвращает `FamilyOut` (`owner` содержит публичный `avatar_name` и `first_name`; `photo_url` в публичной выдаче отключён).

До заявки не возвращает:

- `owner_username`;
- список участников;
- платёжные реквизиты.

### GET /api/families/{family_id}/view

Персонализированная карточка семьи `FamilyViewOut` (опциональный `?invite_code=`):

- при активном членстве или статусе заявки `approved` возвращает `owner_username`;
- до заявки, при `pending`, а также после `rejected`, `cancelled` или `expired` скрывает `owner_username`.

### GET /api/families/invites/{code}

Resolves an active 6-digit family invite and returns the personalized
`FamilyViewOut`. The family may be hidden from general search. A code never
bypasses the normal join-request and owner-approval flow.

If the family is full, lookup still returns `200` with `family.status=full`,
`free_slots=0`, and `can_request=false`.

Errors:

- `400 INVALID_FAMILY_INVITE_CODE`;
- `404 FAMILY_INVITE_NOT_FOUND`;
- `410 FAMILY_INVITE_INACTIVE` after rotation, disabling, or family closing.

Lookup attempts are rate limited. The limiter covers valid and invalid code
shapes so invalid-code enumeration cannot bypass the counter.

### POST /api/families/payment-proofs

Uploads base64 screenshot for a yearly family before creation.
Allowed mime types: `image/png`, `image/jpeg`, `image/webp`. Max size: 5 MB.
Only trusted organizers (`is_trusted_organizer=true`) can upload proofs.

### GET /api/families/{family_id}/payment-proof

Returns stored payment screenshot binary data.
Accessible only to family owner or admin.

### POST /api/families/{family_id}/moderation

Moderates a yearly family (`decision: "approve" | "reject"`).
Accessible only to admins (`TELEGRAM_ADMIN_IDS`) or via `X-Internal-Job-Token`.
Approving sets family status to `active`, records `payment_proof_verified_at`, and notifies the owner.
Rejecting sets family status to `rejected`.

### GET /api/families/{family_id}/audit-log

Returns family action history for the family owner or a family member.
Accepts optional `limit` query parameter, default `50`, minimum `1`, maximum `100`.
Accepts optional `offset` query parameter, default `0`, minimum `0`, maximum `100000`.

Each event contains:

- `action`;
- `actor_user_id`;
- `target_user_id`;
- `target_member_id`;
- `target_request_id`;
- `target_payment_id`;
- `old_status`;
- `new_status`;
- `details`;
- `created_at`.

`details` must not contain plaintext payment phone numbers.

### PATCH /api/families/{family_id}/description

Редактировать описание семьи.

### PATCH /api/families/{family_id}/price

Изменить общую стоимость на будущий период.

Правила:

- только владелец;
- не чаще одного раза в календарный месяц;
- уже созданные платежи не меняются;
- уведомить всех участников.

### PATCH /api/families/{family_id}/payment-day

Изменить дату оплаты.

Правила:

- только владелец;
- только пока семья ни разу не была полной.

### PATCH /api/families/{family_id}/visibility

Owner-only. Sets `is_search_visible`. Hidden families remain available through
an active invite code.

### POST /api/families/{family_id}/confirm-availability

Owner-only. Confirms that the family card is still actual.

Backend:

- requires family status `active` or `full`;
- updates `availability_confirmed_at = now`;
- updates `availability_expires_at = now + 3 days`;
- writes `family_availability_confirmed` to AuditLog.

This does not close, hide, or delete stale families. Freshly confirmed families
are simply ranked higher in discovery.

### Family invite, chat, and requisite management

- `GET /api/families/{family_id}/invite` returns the active code to the owner;
- `POST /api/families/{family_id}/invite` creates or returns the active code;
- `POST /api/families/{family_id}/invite/rotate` revokes the old code and
  creates a new one;
- `POST /api/families/{family_id}/invite/disable` revokes the active code;
- `POST /api/families/{family_id}/chat/kind` sets/changes pending chat kind (`telegram` | `whatsapp`);
- `POST /api/families/{family_id}/chat/whatsapp` binds a `chat.whatsapp.com/...` invite URL;
- `PATCH /api/families/{family_id}/payment-requisite` updates owner's `bank`, `phone`, `recipient_name`.

Codes contain exactly **6 digits**. Closing a family hides it from search and
revokes its active code in the same transaction.

### POST /api/families/{family_id}/close

Запустить закрытие семьи.

Body:

```json
{
  "closes_on": "2026-07-15"
}
```

Backend:

- переводит семью в `closing`;
- отклоняет прошедшую дату;
- устанавливает `closes_at` на конец выбранного календарного дня по времени
  Казахстана (UTC+5);
- отменяет прием новых заявок;
- отменяет будущие `scheduled` платежи и их неотправленные напоминания;
- создает уведомления всем участникам;
- фиксирует выбранную дату в AuditLog.

### POST /api/families/{family_id}/acknowledge-closing

Участник подтверждает, что понял предупреждение о закрытии.

## Family requests

### POST /api/families/{family_id}/requests

Header `Idempotency-Key` is supported and used by the Mini App. Optional body `FamilyRequestCreate` (`join_contact`, `rules_confirmed`) and optional query param `?invite_code=`.

Отправить заявку.

Backend проверяет:

- семья видима (или передан валидный `invite_code`) и принимает заявки;
- нет pending заявки в эту семью;
- нет отказа в этой семье;
- не исчерпан лимит двух самостоятельных отмен (`SELF_CANCEL_LIMIT_REACHED`);
- не превышен лимит трех pending заявок на этот сервис и 10 pending заявок суммарно (`TOTAL_ACTIVE_REQUESTS_LIMIT_REACHED`);
- при наличии `join_contact`/`join_confirm` у сервиса проверяет контакт и подтверждение правил;
- заявка создается со сроком действия **2 часа** (`expires_at = now + 2 hours`), после чего истекает.

Ошибка при четвертой активной заявке:

```json
{
  "error": "SERVICE_ACTIVE_REQUEST_LIMIT_REACHED",
  "message": "У вас уже 3 активные заявки на YouTube. Дождитесь ответа или отмените одну заявку."
}
```

### GET /api/families/requests/me

Query:

- `limit=1..100`, default `50`.
- `offset=0..100000`, default `0`.

Список заявок пользователя.

Каждая заявка содержит краткие данные семьи для карточки UI:

- `family_type`;
- `service_name`;
- `service_variant`;
- `plan_name` для семьи тарифа.
- `owner_username` только для `approved` заявки.

Статусы UI:

- `pending` -> `Ожидает ответа владельца`;
- `approved` -> `Принята`;
- `rejected` -> `Отклонена`;
- `cancelled/family_full` -> `Семья заполнена`;
- `expired` -> `Истекла`.

### GET /api/families/{family_id}/requests

Query:

- `limit=1..100`, default `50`.
- `offset=0..100000`, default `0`.

Список заявок владельца.

Sort:

- `created_at asc`.

### POST /api/families/requests/{request_id}/approve

Одобрить заявку.

Backend:

- транзакционно проверяет место;
- создает `FamilyMember(awaiting_access)`;
- переводит заявку в `approved`;
- если семья стала полной, отменяет остальные pending с `family_full`;
- уведомляет кандидата.

### POST /api/families/requests/{request_id}/reject

Отклонить заявку без причины.

Backend:

- переводит заявку в `rejected`;
- создает `family_request_restrictions`;
- уведомляет кандидата текстом:
  `Заявка отклонена. Вы можете отправить заявку в другую семью.`

### POST /api/families/requests/{request_id}/cancel

Кандидат отменяет `pending` заявку.

Backend:

- переводит заявку в `cancelled/user_cancelled`;
- уведомляет владельца текстом `{name} отменил заявку.`

## Family members

### GET /api/families/me

Query:

- `limit=1..100`, default `50`.
- `offset=0..100000`, default `0`.

Семьи пользователя как владельца и участника.

### GET /api/families/{family_id}/members

Owner-only member list.

Query:

- `limit=1..100`, default `50`.
- `offset=0..100000`, default `0`.

### GET /api/families/{family_id}/payments

Owner-only batch payment list grouped by family member. Use this endpoint for
owner screens instead of one request per member.

Query:

- `limit_per_member=1..50`, default `20`.
- `member_limit=1..100`, default `50`.
- `member_offset=0..100000`, default `0`.

Each item contains:

- `member_id`;
- `payments[]`.

### POST /api/families/members/{member_id}/cancel-before-access

Отменить вступление до выдачи доступа.

Доступно:

- владельцу;
- самому участнику.

Backend:

- проверяет `status = awaiting_access`;
- переводит member в `cancelled_before_access`;
- освобождает место;
- если отменил владелец, уведомляет кандидата;
- платежи и реквизиты не создаются.

### POST /api/families/members/{member_id}/access-provided

Владелец отмечает, что доступ выдан.

Backend:

- переводит member в `awaiting_confirmation`;
- уведомляет участника.

### POST /api/families/members/{member_id}/remind-access-confirmation

Владелец повторно напоминает участнику подтвердить доступ.

Backend:

- доступно только владельцу семьи;
- требует `status = awaiting_confirmation`;
- ограничивает ручные напоминания интервалом 10 минут;
- не меняет статус и не освобождает место;
- создает уведомление и audit event.

### POST /api/families/members/{member_id}/access-issue

Участник в `awaiting_confirmation` сообщает о проблеме с доступом (`MAX_ACCESS_ISSUES_REACHED` при исчерпании лимита).

### GET /api/families/members/{member_id}/payment-requisite

Возвращает открытые `PaymentRequisiteOut` (`bank`, `phone`, `recipient_name`) для участника (после подтверждения доступа) или владельца.

### POST /api/families/members/{member_id}/access-confirmed

Участник подтверждает доступ.

Backend:

- переводит member в `payment_due`;
- создает первый `FamilyPayment(due)`;
- открывает реквизиты в ответе;
- запускает 30-минутный срок.

Response (`AccessConfirmationResult`):

```json
{
  "member": { "...": "FamilyMemberOut" },
  "payment": { "...": "FamilyPaymentOut" },
  "payment_requisite": {
    "bank": "kaspi",
    "phone": "+77001234567",
    "recipient_name": "Иван И."
  }
}
```

### POST /api/families/members/{member_id}/leave

Участник выходит сам.

Backend:

- освобождает место сразу;
- отменяет будущие платежи;
- не пересчитывает оплаченные суммы.

### POST /api/families/members/{member_id}/remove

Владелец немедленно удаляет участника.

Body:

```json
{
  "reason": "no_payment"
}
```

Допустимые причины: `no_payment`, `no_response`, `access_issue`,
`mutual_agreement`, `other`.

Backend:

- переводит member в `removed`;
- записывает причину и время удаления;
- сразу освобождает место;
- отменяет будущие платежи участника;
- уведомляет участника;
- сохраняет действие в AuditLog.

### POST /api/families/members/{member_id}/acknowledge-removal

Эндпоинт удален вместе с отложенным удалением: участник удаляется сразу
(см. `mvp-spec.md`, «Выход и закрытие семьи»).

## Payments

### GET /api/families/payments/me

Query:

- `limit=1..100`, default `50`.
- `offset=0..100000`, default `0`.

Платежи пользователя.

Отмененный будущий платеж содержит:

- `status = cancelled`;
- `cancelled_at`;
- `cancel_reason = member_left|member_removed|family_closing|family_closed`.

### GET /api/families/members/{member_id}/payments

Member payment history. Available to the member and to the family owner.

Query:

- `limit=1..100`, default `50`.
- `offset=0..100000`, default `0`.

### POST /api/families/members/{member_id}/prepayments

Активный участник создает один ближайший будущий период в состоянии `due`.
Повторно создать следующий период нельзя, пока семейный календарь не перейдет
дальше. После перевода используются обычные `Оплатил` и подтверждение владельца.

### POST /api/families/members/{member_id}/prepayments/record-paid

Владелец после договоренности вручную отмечает несколько будущих периодов.

Body:

```json
{
  "periods": 3
}
```

Для месячной семьи доступно до `12` периодов за действие, для годовой — только `1` (`YEARLY_PREPAYMENT_LIMIT_REACHED`).
Каждый период хранится отдельным `FamilyPayment(kind=prepaid, status=paid)`.

### POST /api/families/payments/{payment_id}/report-paid

Участник нажимает `Оплатил`.

Backend:

- переводит payment в `payment_reported`;
- останавливает напоминания участнику;
- уведомляет владельца сразу, через 10, 20, 40 минут и затем раз в сутки.

### POST /api/families/payments/{payment_id}/cancel-report

Участник отменяет ошибочное `Оплатил` до подтверждения владельцем.

### POST /api/families/payments/{payment_id}/confirm

Владелец подтверждает получение.

Backend:

- переводит payment в `paid`;
- если первый платеж, переводит member в `active`;
- уведомляет участника `Владелец подтвердил оплату.`

### POST /api/families/payments/{payment_id}/not-received

Владелец нажимает `Не получил оплату`.

Backend:

- переводит payment в `due`;
- уведомляет участника:
  `Владелец не подтвердил получение оплаты. Проверьте перевод или свяжитесь с владельцем.`

## Jobs

Эти операции запускаются планировщиком, а не пользователем:

- `expire_family_requests`;
- `send_access_confirmation_reminders`;
- `mark_overdue_first_payments`;
- `create_regular_payments`;
- `activate_regular_payments`;
- `send_regular_payment_reminders`;
- `mark_overdue_regular_payments`;
- `send_owner_payment_confirmation_reminders`;
- `close_due_families`;
- `send_closing_acknowledgement_reminders`;
- `cleanup_expired_idempotency_records`;
- `expire_marketplace_listings`;
- `send_marketplace_listing_expiry_reminders`.

### POST /api/internal/jobs/run-due

Requires `X-Internal-Job-Token` outside development.

Each due-job step is committed separately. If one step fails, the failed step is
rolled back, later steps continue, and the response includes:

- `job_errors[].step`;
- `job_errors[].error_type`;
- `job_errors[].message`.

When there are no failures, `job_errors` is an empty list and the response is
HTTP 200. If any step fails, the completed result is returned with HTTP 503 so
the scheduler cannot report a false successful heartbeat.

### GET /api/internal/jobs/status

Protected by `X-Internal-Job-Token`.

Returns background health counters:

- notification queue counts by status;
- stale due notifications;
- notification failures from the last 24 hours;
- due Family Engine backlog counts;
- due Marketplace backlog: истекшие объявления;
- recent notification failure samples without user profiles, message text, or
  payment requisites.

`status` is `ok` when there are no warnings and `attention` when the backend
sees stale notifications, recent notification failures, or backlog that exceeds
one configured processing capacity.

### POST /api/internal/jobs/dispatch-notifications

Protected by `X-Internal-Job-Token`. Dispatches pending outbox rows to Telegram Bot API (`DispatchNotificationsResult`: selected/sent/retried/failed counts).

### GET /api/internal/jobs/health

Protected by `X-Internal-Job-Token`.

Returns the same payload as `/api/internal/jobs/status`.

HTTP status:

- `200` when `status=ok`;
- `503` when `status=attention`.

Use this endpoint for heartbeat checks. Use `/status` for dashboards and manual
inspection.

## Marketplace: мобильные гигабайты

Все изменяющие операции принимают `Idempotency-Key`. В production API доступен
только при `MARKETPLACE_GB_ENABLED=true`.

Изменяющие Marketplace endpoints защищены rate limiter: создание объявлений
и заявок ограничено часовым окном, напоминания имеют отдельный строгий лимит,
а действия продавца защищены от коротких повторных всплесков.

- `GET /api/marketplace/operators` - активные проверенные операторы (`tele2`, `beeline`, `activ`);
- `GET /api/marketplace/price-insight?operator={slug}` - медиана и типичный
  диапазон цены по другим активным объявлениям; значения скрыты при выборке
  меньше пяти;
- `GET /api/marketplace/listings` - ограниченный cursor-каталог с фильтром и сортировкой;
- `GET /api/marketplace/listings/me` - объявления текущего продавца;
- `GET /api/marketplace/listings/{id}` - карточка объявления (учитывает уникальный просмотр `views_count`);
- `POST /api/marketplace/listings` - создать объявление (`operator_slug`, `sale_mode`: `per_gb` | `bundle`, `price_per_gb_kzt` или `bundle_price_kzt` + `max_gb`, `description`);
- `PATCH /api/marketplace/listings/{id}` - изменить цену, лимит `max_gb` (в сторону уменьшения) или описание;
- `POST /api/marketplace/listings/{id}/pause|resume|renew|archive` - управление публикацией;
- `POST /api/marketplace/listings/{id}/requests` - заявка с выбранным `amount_gb`;
- `GET /api/marketplace/requests/me?role=buyer|seller` - ограниченный cursor-список заявок;
- `GET /api/marketplace/actions/me` - общие счетчики действий по ГБ и аккаунтам;
- `POST /api/marketplace/requests/{id}/accept|reject|cancel|close|remind` - переходы заявки (`remind` через 1 час по умолчанию).

Username второй стороны и Telegram-ссылка отсутствуют до `accepted`. API не
принимает телефон, банковские реквизиты, чек или подтверждение передачи ГБ.
Принятие означает только согласие начать диалог и не резервирует виртуальный
остаток. Продление разрешено в последний день срока или после истечения.

## Marketplace: аккаунты и доступы

API доступен в production при `MARKETPLACE_ACCOUNTS_ENABLED=true`. Объявление
действует 30 дней (не более `10` активных объявлений на продавца). Платформа не
хранит реквизиты аккаунта и не подтверждает оплату или передачу доступа.

- `GET /api/marketplace/accounts/services` - 26 сервисов из `account_catalog.py`
  с `plans[]` (`code`, `name`, `full_name`, `periods` в месяцах), `deliveries[]`
  и `keywords[]` для поиска;
- `GET /api/marketplace/accounts/listings` - cursor-каталог с фильтром и сортировкой;
- `GET /api/marketplace/accounts/listings/me` - объявления продавца;
- `GET /api/marketplace/accounts/listings/{id}` - карточка объявления (с `views_count`);
- `POST /api/marketplace/accounts/listings` - опубликовать объявление:
  `service_slug`, `plan_code`, `period_months`, `delivery`
  (`own_account|ready_account`), `price_kzt`. Свободного текста нет: название
  собирается на сервере, например «ChatGPT Plus · 1 месяц, на аккаунт
  покупателя». Ошибки: `ACCOUNT_PLAN_UNAVAILABLE`, `ACCOUNT_PERIOD_UNAVAILABLE`,
  `ACCOUNT_DELIVERY_UNAVAILABLE`;
- `PATCH /api/marketplace/accounts/listings/{id}` - изменить тариф, срок, способ
  передачи или цену. У объявлений без тарифа (созданных до каталога) тариф
  указывают целиком, иначе `ACCOUNT_PLAN_REQUIRED`; старое описание при этом
  удаляется;
- `POST /api/marketplace/accounts/listings/{id}/pause|resume|renew|archive` - управление публикацией;
- `POST /api/marketplace/accounts/listings/{id}/requests` - заявка покупателя;
- `GET /api/marketplace/accounts/requests/me?role=buyer|seller` - заявки пользователя;
- `POST /api/marketplace/accounts/requests/{id}/accept|reject|cancel|remind` - действия по заявке;
- `POST /api/marketplace/accounts/requests/{id}/close` - убрать принятый контакт из активных.

## Local Dev API (`/api/dev`, только при `APP_ENV=development` и `DEV_AUTH_ENABLED=true`)

Не публикуется в production и в OpenAPI production-сборки (`dev/api.py`):
`POST /api/dev/reset-demo-data`, `POST /api/dev/seed-account-orders`, `POST /api/dev/clear-archive`,
`POST /api/dev/clean-all`, `POST /api/dev/purge-all`, `POST /api/dev/reset-and-seed`,
`DELETE /api/dev/families/{family_id}`, `POST /api/dev/families/delete-all`.

Username второй стороны и Telegram-ссылка отсутствуют до `accepted`. API не
принимает логин, пароль, банковские реквизиты или подтверждение передачи
аккаунта. Продавец может принять несколько заявок, а объявление после контакта
остаётся активным. Покупатель может отменить `pending` или `accepted` заявку.
