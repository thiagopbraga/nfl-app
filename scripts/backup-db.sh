#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

if [[ ! -f .env ]]; then
  echo "Erro: arquivo .env nao encontrado em $APP_DIR."
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

POSTGRES_USER="${POSTGRES_USER:-nfl}"
POSTGRES_DB="${POSTGRES_DB:-nfl_app}"

mkdir -p backups
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="backups/${POSTGRES_DB}_${STAMP}.sql.gz"

echo "==> Gerando backup em $OUT_FILE..."
docker compose -f docker-compose.prod.yml exec -T db \
  pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > "$OUT_FILE"

echo "==> Mantendo apenas os 7 backups mais recentes..."
ls -1t backups/*.sql.gz 2>/dev/null | tail -n +8 | xargs -r rm -f
ls -lh "$OUT_FILE"
