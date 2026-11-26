# Схема БД MVP

База данных MVP - PostgreSQL. Названия таблиц приведены в snake_case.

Документ описывает логическую схему и обязательные ограничения. Конкретная ORM
может отличаться, но не должна менять доменные правила.

## Enums

```sql
user_status = active | restricted

family_status = pending_review | active | full | closing | closed | rejected
family_period = monthly | yearly

family_member_role = owner | member
family_member_status =
  awaiting_access | awaiting_confirmation | payment_due | active |
  left | removed | cancelled_before_access

family_request_status = pending | approved | rejected | cancelled | expired
family_request_cancel_reason =
  user_cancelled | family_full |
  owner_cancelled_before_access | candidate_cancelled_before_access

family_payment_kind = first | regular | prepaid
family_payment_status =
  scheduled | due | payment_reported | paid | overdue | cancelled

notification_status = pending | sent | failed | cancelled
```

## users

```sql
users (
  id uuid primary key,
  telegram_user_id bigint not null unique,
  username text not null,
  first_name text not null,
  last_name text,
  photo_url text,
  public_name text unique,
  bio text check (bio is null or length(bio) <= 140),
  is_trusted_organizer boolean not null default false,
  status user_status not null default 'active',
  created_at timestamptz not null,
  updated_at timestamptz not null
)
```

Правила:

- `username` обязателен;
- телефон пользователя не хранится;
- Telegram-профиль обновляется при входе.

## user_ratings

```sql
user_ratings (
  id uuid primary key,
  rater_user_id uuid not null references users(id) on delete cascade,
  ratee_user_id uuid not null references users(id) on delete cascade,
  deal_kind text not null check (deal_kind in ('family_member', 'marketplace_gb', 'marketplace_account')),
  deal_id uuid not null,
  score int not null check (score between 1 and 5),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  check (rater_user_id <> ratee_user_id),
  unique (rater_user_id, deal_kind, deal_id)
)
```

Индекс: `create index user_ratings_ratee_idx on user_ratings(ratee_user_id);`

## family_services

```sql
family_services (
  id uuid primary key,
  slug text not null unique,
  name text not null,
  variant text,
  family_type text not null,
  category text not null,
  subcategory text,
  max_members int not null,
  supported_periods jsonb not null,
  status text not null,
  metadata jsonb not null,
  created_at timestamptz not null,
  updated_at timestamptz not null
)
```

Правила:

- `max_members between 2 and 8`;
- создать семью можно только при `status = 'active'`;
- каталог импортируется из `data/family-services.json` после ручной проверки.

## families

```sql
families (
  id uuid primary key,
  service_id uuid not null references family_services(id),
  owner_user_id uuid not null references users(id),
  family_type text not null,
  plan_name text,
  full_speed_gb int,
  status family_status not null,
  period family_period not null,
  max_members int not null,
  active_members_count int not null,
  has_been_full boolean not null default false,
  total_price_kzt int not null,
  member_share_kzt int not null,
  rounding_delta_kzt int not null,
  payment_day int not null,
  next_payment_date date not null,
  description text,
  owner_rules text,
  is_search_visible boolean not null default true,
  availability_confirmed_at timestamptz,
  availability_expires_at timestamptz,
  price_updated_at timestamptz,
  closing_started_at timestamptz,
  closes_at timestamptz,
  payment_proof_verified_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null
)
```

Индексы:

```sql
create index families_search_idx
  on families(service_id, period, status, next_payment_date);

create index families_owner_idx
  on families(owner_user_id, status);

create index families_discovery_idx
  on families(family_type, created_at desc)
  where status = 'active';

create index families_discovery_visible_created_idx
  on families(created_at desc)
  where status = 'active'
    and is_search_visible = true
    and active_members_count < max_members;

create index families_discovery_visible_type_created_idx
  on families(family_type, created_at desc)
  where status = 'active'
    and is_search_visible = true
    and active_members_count < max_members;

create index families_search_availability_idx
  on families(status, is_search_visible, family_type, availability_confirmed_at);
```

Правила:

- `active_members_count <= max_members`;
- `max_members <= 8`;
- `payment_day between 1 and 31`;
- `plan_name is null or length(trim(plan_name)) between 1 and 120`;
- для новых семей тарифов приложение требует `plan_name`, а для подписок
  запрещает его; `null` в БД сохранён для совместимости со старыми строками;
- `member_share_kzt % 50 = 0`;
- `rounding_delta_kzt = member_share_kzt * max_members - total_price_kzt`;
- сервис, период и вместимость не меняются после создания;
- максимум две активные семьи владельца проверяется транзакцией с блокировкой
  владельца;
- `status = full`, когда `active_members_count = max_members`;
- `status = active`, когда место освободилось и семья не закрывается.

## family_payment_requisites

```sql
family_payment_requisites (
  id uuid primary key,
  family_id uuid not null unique references families(id) on delete cascade,
  bank text not null,
  encrypted_phone text not null,
  encrypted_recipient_name text,
  created_at timestamptz not null,
  updated_at timestamptz not null
)
```

Правила:

- `bank in ('kaspi', 'halyk', 'freedom', 'jusan')`;
- номер карты и IBAN не принимаются;
- телефон и опциональное имя получателя хранятся в зашифрованном виде как платёжный реквизит владельца;
- реквизит не используется для входа, поиска или связи.

## family_members

```sql
family_members (
  id uuid primary key,
  family_id uuid not null references families(id) on delete cascade,
  user_id uuid not null references users(id),
  role family_member_role not null,
  status family_member_status not null,
  joined_at timestamptz not null,
  access_provided_at timestamptz,
  join_contact_kind text,
  encrypted_join_contact text,
  access_issue_reported_at timestamptz,
  access_confirmed_at timestamptz,
  removal_reason text,
  left_at timestamptz,
  removed_at timestamptz,
  cancelled_at timestamptz,
  closing_acknowledged_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null
)
```

Индексы:

```sql
create unique index family_one_owner_idx
  on family_members(family_id)
  where role = 'owner';

create unique index family_active_member_unique_idx
  on family_members(family_id, user_id)
  where status in (
    'awaiting_access',
    'awaiting_confirmation',
    'payment_due',
    'active'
  );

create index family_members_user_idx
  on family_members(user_id, status);

create index family_members_family_status_joined_idx
  on family_members(family_id, status, joined_at);
```

Правила:

- владелец создается вместе с семьей;
- активные статусы участвуют в `active_members_count`;
- терминальные статусы остаются для истории.

## family_requests

```sql
family_requests (
  id uuid primary key,
  family_id uuid not null references families(id) on delete cascade,
  user_id uuid not null references users(id),
  status family_request_status not null,
  cancel_reason family_request_cancel_reason,
  join_contact_kind text,
  encrypted_join_contact text,
  created_at timestamptz not null,
  expires_at timestamptz not null,
  decided_at timestamptz,
  cancelled_at timestamptz,
  expired_at timestamptz
)
```

Индексы:

```sql
create unique index family_pending_request_unique_idx
  on family_requests(family_id, user_id)
  where status = 'pending';

create index family_requests_owner_queue_idx
  on family_requests(family_id, status, created_at);

create index family_requests_user_idx
  on family_requests(user_id, status, created_at);

create index family_requests_family_user_created_desc_idx
  on family_requests(family_id, user_id, created_at desc);
```

Финальный запрет после отказа:

```sql
family_request_restrictions (
  family_id uuid not null references families(id),
  user_id uuid not null references users(id),
  reason text not null,
  created_at timestamptz not null,
  primary key (family_id, user_id)
)
```

Правила транзакций:

- перед созданием заявки проверить отсутствие `family_request_restrictions`;
- перед созданием заявки проверить не больше двух `cancelled/user_cancelled` в
  эту семью;
- перед созданием заявки проверить не больше трех `pending` заявок пользователя
  на тот же сервис;
- при `rejected` вставить запись в `family_request_restrictions`;
- при заполнении семьи отменить остальные `pending` заявки с `family_full`;
- job истечения заявок переводит просроченные `pending` в `expired`.

Ограничение на три заявки на сервис требует транзакционной проверки, потому что
сервис находится через `families.service_id`.

## family_owner_metrics

```sql
family_owner_metrics (
  id uuid primary key,
  owner_user_id uuid not null unique references users(id) on delete cascade,
  requests_received_count int not null default 0,
  requests_approved_count int not null default 0,
  requests_rejected_count int not null default 0,
  requests_expired_count int not null default 0,
  requests_cancelled_by_candidate_count int not null default 0,
  responses_count int not null default 0,
  response_time_seconds_total int not null default 0,
  last_request_received_at timestamptz,
  last_response_at timestamptz,
  last_request_expired_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null
)
```

Indexes:

```sql
create index family_owner_metrics_owner_user_id_idx
  on family_owner_metrics(owner_user_id);
```

Rules:

- internal-only owner reliability foundation, not public rating in MVP;
- updated when an owner receives, approves, rejects, or lets a request expire;
- candidate self-cancel is counted separately and does not punish the owner;
- response speed is stored as total seconds plus response count, so average
  response time can be calculated later without scanning all requests.

## family_payments

```sql
family_payments (
  id uuid primary key,
  family_id uuid not null references families(id),
  member_id uuid not null references family_members(id),
  kind family_payment_kind not null,
  status family_payment_status not null,
  amount_kzt int not null,
  period family_period not null,
  period_start date not null,
  period_end date not null,
  due_at timestamptz not null,
  requisites_opened_at timestamptz,
  reported_paid_at timestamptz,
  confirmed_paid_at timestamptz,
  overdue_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null,
  updated_at timestamptz not null
)
```

Индексы:

```sql
create unique index family_payment_unique_period_idx
  on family_payments(member_id, period_start, period_end, kind);

create index family_payments_due_idx
  on family_payments(status, due_at);

create index family_payments_member_idx
  on family_payments(member_id, status);

create index family_payments_family_status_due_idx
  on family_payments(family_id, status, due_at);

create index family_payments_member_due_created_desc_idx
  on family_payments(member_id, due_at desc, created_at desc);

create index family_payments_reported_paid_reminder_idx
  on family_payments(reported_paid_at asc)
  where status = 'payment_reported'
    and reported_paid_at is not null;
```

Правила:

- `amount_kzt > 0`;
- первый платеж получает `due_at = requisites_opened_at + interval '30 minutes'`;
- регулярные платежи переходят в `overdue` через 24 часа после даты оплаты;
- `paid` ставится только действием владельца;
- участник самостоятельно создает не больше одного ближайшего будущего
  `prepaid` периода;
- владелец после договоренности может записать несколько оплаченных периодов;
- будущий `scheduled` платеж становится `cancelled` при выходе, удалении или
  закрытии семьи, а причина остается в `cancel_reason`.

## Жизненный цикл удаления и закрытия

Правила:

- новое удаление участника выполняется владельцем сразу;
- причина хранится в `family_members.removal_reason`;
- допустимые причины: `no_payment`, `no_response`, `access_issue`,
  `mutual_agreement`, `other`;
- подтверждение предупреждения о закрытии хранится в
  `family_members.closing_acknowledged_at`;
- `closes_at` соответствует концу выбранного владельцем календарного дня;
- отсутствие подтверждения участника не продлевает срок закрытия;
- бот напоминает участнику ежедневно до подтверждения.

## notification_jobs

```sql
notification_jobs (
  id uuid primary key,
  recipient_user_id uuid not null references users(id),
  event_type text not null,
  payload jsonb not null,
  status notification_status not null,
  available_at timestamptz not null,
  attempts int not null,
  sent_at timestamptz,
  failed_at timestamptz,
  error text,
  created_at timestamptz not null,
  updated_at timestamptz not null
)
```

Индексы:

```sql
create index notification_jobs_dispatch_status_available_created_idx
  on notification_jobs(status, available_at asc, created_at asc);

create index notification_jobs_recipient_event_status_idx
  on notification_jobs(recipient_user_id, event_type, status);
```

Правила:

- бизнес-модули создают jobs, но отправка не меняет бизнес-состояние;
- повторная отправка допускается для failed jobs;
- критичные уведомления нельзя отключить.

## family_audit_logs

```sql
family_audit_logs (
  id uuid primary key,
  family_id uuid not null references families(id),
  actor_user_id uuid references users(id),
  target_user_id uuid references users(id),
  target_member_id uuid references family_members(id),
  target_request_id uuid references family_requests(id),
  target_payment_id uuid references family_payments(id),
  action text not null,
  old_status text,
  new_status text,
  details jsonb not null,
  created_at timestamptz not null
)
```

Индекс:

```sql
create index family_audit_logs_family_idx
  on family_audit_logs(family_id, created_at);

create index family_audit_action_created_idx
  on family_audit_logs(action, created_at);
```

Правила:

- audit log append-only;
- не удалять события при закрытии семьи;
- не хранить в payload незашифрованные платежные телефоны.

## family_invites

```sql
family_invites (
  id uuid primary key,
  family_id uuid not null references families(id) on delete cascade,
  code text not null unique check (length(code) = 6),
  status text not null check (status in ('active', 'revoked')),
  revoked_reason text,
  created_at timestamptz not null,
  revoked_at timestamptz
)
```

Инвайт-код строго 6 цифр (`\d{6}`). Only one active code is allowed per family through a partial unique index.
Revoked codes remain in history and are never assigned to another family.
`families.is_search_visible` controls only general discovery; invite resolution
still applies family status, capacity, request restrictions, and owner approval.

## family_payment_proofs

```sql
family_payment_proofs (
  id uuid primary key,
  family_id uuid references families(id) on delete cascade,
  uploader_user_id uuid not null references users(id),
  content_type text not null,
  file_size int not null,
  sha256 text not null,
  file_data bytea not null,
  status text not null default 'uploaded',
  reviewed_by_telegram_id bigint,
  reviewed_at timestamptz,
  rejection_reason text,
  telegram_file_id text,
  created_at timestamptz not null,
  updated_at timestamptz not null
)
```

Индексы:
```sql
create index family_payment_proofs_uploader_idx on family_payment_proofs(uploader_user_id, status);
create index family_payment_proofs_status_idx on family_payment_proofs(status, created_at desc);
```

## family_chats

```sql
family_chats (
  id uuid primary key,
  family_id uuid not null unique references families(id) on delete cascade,
  kind text not null check (kind in ('telegram', 'whatsapp')),
  status text not null check (status in ('pending', 'connected')),
  connect_token text not null unique,
  telegram_chat_id bigint unique,
  encrypted_invite_url text,
  connected_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null
)
```

## public_name_pool

```sql
public_name_pool (
  id integer primary key autoincrement,
  name text not null unique,
  modifier text not null,
  mascot text not null,
  assigned_user_id uuid unique references users(id) on delete set null,
  assigned_at timestamptz
)
```

Индекс: `create index public_name_pool_assignment_idx on public_name_pool(assigned_user_id, id);`

## idempotency_records

```sql
idempotency_records (
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  operation text not null,
  idempotency_key text not null,
  request_hash text not null,
  resource_type text,
  resource_id uuid,
  created_at timestamptz not null,
  unique (user_id, operation, idempotency_key)
)
```

The backend writes the idempotency record and domain resource in the same
transaction. The table is denied to Supabase client roles and can later be
reused by Marketplace operations.

## Marketplace Engine: мобильные гигабайты

Миграция `20260713_0023` добавляет модуль. Миграции `0024-0026` содержат раннюю модель учёта остатка, `20260714_0027` и `0028` закрепляют модель объявлений с целыми ГБ, а миграции `0037`, `0040` и `0043` добавляют дату доступности оператора, уникальные просмотры и пакетный формат:

- `marketplace_operators` - активность оператора (`is_active`), `min_lot_gb`, `max_lot_gb`, `amount_step_gb`, `validity_days`, `fee_note`, `conditions`, `source_url`, `verified_at`, `available_until`;
- `marketplace_listings` - продавец, оператор, `sale_mode` (`per_gb` | `bundle`), `price_per_gb_kzt`, `bundle_price_kzt`, `max_gb`, описание, статус, `views_count`, `published_at`, `expires_at`, `expiry_reminder_sent_at`;
- `marketplace_listing_views` - уникальные просмотры `(listing_id, viewer_user_id)`;
- `marketplace_listing_requests` - покупатель, статус, выбранный объем,
  снимок цены и итог `sold|not_sold`.

Статусы объявления: `active`, `paused`, `expired`, `archived`. Статусы заявки:
`pending`, `accepted`, `rejected`, `cancelled`, `closed`, `expired`.

Ключевые гарантии БД:

- положительная цена за 1 ГБ, ограничение для `bundle` (`bundle_price_kzt > 0` и `max_gb >= 1`), `views_count >= 0` и длина описания <= 300;
- одно управляемое объявление продавца на одного оператора;
- один активный запрос покупателя на одно объявление через частичный unique index;
- индексы каталога, объявлений продавца, заявок покупателя и входящих заявок;
- внешние ключи заявок используют `RESTRICT`, таблиц просмотров — `CASCADE`;
- RLS включен, роли Supabase `anon` и `authenticated` не имеют прямого доступа.

Marketplace доступен только через backend API и не имеет внешних ключей на
`families`, `family_members`, `family_requests` или `family_payments`.

## Marketplace Engine: аккаунты

Миграция `20260720_0030` добавляет отдельные таблицы, `20261028_0038` вводит структурированный каталог на 26 сервисов, а `20261111_0040` добавляет счётчик просмотров:

- `marketplace_account_services` - справочник 26 официальных сервисов из `account_catalog.py`;
- `marketplace_account_listings` - продавец, сервис, серверное название, `price_kzt`, `plan_code`, `period_months` (`1, 3, 6, 12`), `delivery` (`own_account|ready_account`), `views_count`, статус и 30-дневный срок (`description` сохраняется только у старых строк);
- `marketplace_account_listing_views` - уникальные просмотры `(listing_id, viewer_user_id)`;
- `marketplace_account_requests` - покупатель, снимок объявления, состояние
  контакта и результат `sold|not_sold`.

Остаток и количество товара не хранятся. Один покупатель может иметь только
одну активную заявку на объявление, но разные покупатели не блокируют друг
друга. Принятие заявки не закрывает объявление. Логины, пароли и банковские
реквизиты в этих таблицах отсутствуют. На PostgreSQL включен RLS; прямой доступ
ролей Supabase закрывается, если эти роли существуют в конкретной базе.

## Транзакционные сценарии

### Одобрение заявки

1. Заблокировать строку `families` по `family_id`.
2. Проверить статус и наличие места.
3. Заблокировать `family_requests` по `request_id`.
4. Проверить `status = 'pending'`.
5. Создать `family_members(awaiting_access)`.
6. Перевести request в `approved`.
7. Увеличить `active_members_count`.
8. Если семья стала полной, перевести `families.status = 'full'`.
9. Отменить остальные `pending` заявки с `family_full`.
10. Создать audit events и notification jobs.

### Подтверждение доступа участником

1. Заблокировать `family_members`.
2. Проверить `status = 'awaiting_confirmation'`.
3. Перевести member в `payment_due`.
4. Создать `family_payments(kind='first', status='due')`.
5. Установить `due_at = now() + 30 minutes`.
6. Открыть реквизиты только в ответе этому участнику.
7. Создать audit event.

### Подтверждение оплаты владельцем

1. Заблокировать `family_payments`.
2. Проверить `status = 'payment_reported'`.
3. Перевести payment в `paid`.
4. Если member был `payment_due`, перевести его в `active`.
5. Остановить reminders.
6. Уведомить участника.
7. Создать audit event.
