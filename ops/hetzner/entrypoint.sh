#!/usr/bin/env sh
set -eu

python -m subsmarket.ops.check_deploy_config
alembic upgrade head
python -m subsmarket.catalog.seed

exec uvicorn subsmarket.main:app \
  --host 0.0.0.0 \
  --port "${PORT:-8000}" \
  --workers "${UVICORN_WORKERS:-2}" \
  --limit-concurrency "${UVICORN_LIMIT_CONCURRENCY:-100}" \
  --proxy-headers \
  --forwarded-allow-ips="*"
