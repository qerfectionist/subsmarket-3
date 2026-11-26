# Деплой на Hetzner Cloud + Cloudflare Pages (~$6.5/мес)

Все конфиги уже подготовлены и не ломают текущие настройки Render и Vercel.

## 1. Создать сервер в Hetzner Cloud
1. Тип: **CX23** (`2 vCPU, 4 GB RAM, 40 GB NVMe`), регион **Falkenstein** или **Helsinki**.
2. ОС: **Ubuntu 24.04 LTS**, добавить свой SSH-ключ.
3. В **Hetzner Cloud Firewall** открыть только: `22/tcp` (SSH), `80/tcp`, `443/tcp`. Включить авто-обновления на сервере и установить Docker:

```bash
curl -fsSL https://get.docker.com | sh
git clone https://github.com/qerfectionist/subsmarket-3.git /opt/subsmarket
cd /opt/subsmarket
```

## 2. Настроить секреты
```bash
cp ops/hetzner/.env.production.example ops/hetzner/.env.production
chmod 600 ops/hetzner/.env.production
nano ops/hetzner/.env.production
```
Заполнить все поля `CHANGE_ME_*` (пароли БД и Redis внутри `DATABASE_URL` и `RATE_LIMIT_REDIS_URL` должны совпадать с `POSTGRES_PASSWORD` и `REDIS_PASSWORD`).

## 3. Перенести базу с Supabase (если уже есть данные)
Если база ещё пустая — пропустите этот шаг, миграции накатятся автоматически.
```bash
pg_dump "$OLD_SUPABASE_DATABASE_URL" --no-owner --no-acl -Fc -f /tmp/supabase.dump
docker compose -f ops/hetzner/docker-compose.yml --env-file ops/hetzner/.env.production up -d postgres
docker compose -f ops/hetzner/docker-compose.yml --env-file ops/hetzner/.env.production exec -T postgres \
  pg_restore -U subsmarket -d subsmarket --no-owner --no-acl < /tmp/supabase.dump
rm -f /tmp/supabase.dump
```

## 4. Запустить Backend + Postgres + Redis + Caddy
```bash
docker compose -f ops/hetzner/docker-compose.yml --env-file ops/hetzner/.env.production up -d --build
```
Контейнер `api` сам проверит env (`check_deploy_config`), накатит `alembic upgrade head`, загрузит каталог и запустит Uvicorn. Caddy автоматически получит TLS-сертификат.

## 5. Переключить DNS и Cloudflare Pages
1. В **Cloudflare DNS** поменять `api` (CNAME) на A-запись IP вашего Hetzner VPS (**Proxied / оранжевое облако** включено, SSL/TLS режим — **Full (strict)**).
2. В **Cloudflare Pages** подключить репозиторий:
   - Root directory: `frontend`
   - Build command: `npm run build`
   - Output directory: `dist`
   - Env: `VITE_API_BASE_URL=https://api.subsmarket.xyz`, `VITE_TELEGRAM_MINI_APP_LINK=https://t.me/subscription_market_bot`
   - Подключить домены `subsmarket.xyz` и `www.subsmarket.xyz` (заголовки и SPA-редиректы уже в `frontend/public/_headers` и `_redirects`).

## 6. Привязать Telegram-бота и ежедневные бэкапы
```bash
docker compose -f ops/hetzner/docker-compose.yml --env-file ops/hetzner/.env.production exec api \
  python -m subsmarket.bot.set_webhook
```
В `@BotFather` (или через `setChatMenuButton`) выставить URL Mini App `https://subsmarket.xyz`, а на сервере добавить cron в `crontab -e` на 03:00 UTC:
```cron
0 3 * * * /opt/subsmarket/ops/hetzner/backup-to-r2.sh >> /var/log/subsmarket-backup.log 2>&1
```
Финальная проверка с локального ПК: `npm run production:check`.
