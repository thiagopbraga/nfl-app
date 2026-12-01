#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

if [[ ! -f .env ]]; then
  echo "Erro: arquivo .env nao encontrado em $APP_DIR."
  echo "Execute: cp .env.prod.example .env && nano .env"
  exit 1
fi

if grep -qE 'CHANGE_ME_STRONG_DB_PASSWORD|CHANGE_ME_STRONG_JWT_SECRET' .env; then
  echo "Erro: substitua POSTGRES_PASSWORD e JWT_SECRET_KEY no .env antes do deploy."
  exit 1
fi

echo "==> Atualizando codigo da branch main..."
git pull --ff-only origin main

echo "==> Subindo containers de producao (docker-compose.prod.yml)..."
docker compose -f docker-compose.prod.yml up -d --build --remove-orphans

echo "==> Aguardando backend ficar saudavel..."
for attempt in $(seq 1 24); do
  if docker compose -f docker-compose.prod.yml exec -T backend \
    .venv/bin/python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=3).read().decode())" 2>/dev/null; then
    echo "==> Deploy concluido com sucesso!"
    docker compose -f docker-compose.prod.yml ps
    docker image prune -f >/dev/null 2>&1 || true
    exit 0
  fi
  sleep 5
done

echo "Erro: backend nao respondeu ao healthcheck a tempo."
docker compose -f docker-compose.prod.yml logs --tail=80 backend
exit 1
