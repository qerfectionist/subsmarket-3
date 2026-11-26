#!/usr/bin/env sh
set -eu

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="${ENV_FILE:-$SCRIPT_DIR/.env.production}"
COMPOSE_FILE="$SCRIPT_DIR/docker-compose.yml"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/subsmarket}"

if [ -f "$ENV_FILE" ]; then
  set -a
  . "$ENV_FILE"
  set +a
fi

POSTGRES_DB="${POSTGRES_DB:-subsmarket}"
POSTGRES_USER="${POSTGRES_USER:-subsmarket}"
STAMP="$(date -u +%Y%m%d-%H%M%SZ)"
OUT_FILE="$BACKUP_DIR/subsmarket-$STAMP.dump"

mkdir -p "$BACKUP_DIR"

docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --compress=9 > "$OUT_FILE"

if [ -n "${R2_BUCKET:-}" ] && [ -n "${R2_ENDPOINT_URL:-}" ]; then
  if ! command -v aws >/dev/null 2>&1; then
    echo "aws CLI not found; local dump saved at $OUT_FILE" >&2
    exit 1
  fi
  aws s3 cp "$OUT_FILE" "s3://${R2_BUCKET}/postgres/subsmarket-$STAMP.dump" \
    --endpoint-url "$R2_ENDPOINT_URL"
fi

find "$BACKUP_DIR" -name 'subsmarket-*.dump' -type f -mtime +7 -delete
echo "Backup saved: $OUT_FILE"
