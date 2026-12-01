# Guia de Deploy e Execução com Docker — Gridiron Hub

Este guia mostra como subir o **Gridiron Hub** completo localmente via Docker Compose ou publicar em produção com **HTTPS** (necessário para instalar como PWA no celular e receber notificações Web Push em segundo plano).

---

## Opção 1 — Docker Compose Local (PostgreSQL + FastAPI + Nginx PWA)

Na raiz do repositório:

```bash
docker compose up --build -d
```

- **Frontend PWA (Nginx):** `http://localhost:8080`
- **Backend FastAPI + Swagger:** `http://localhost:8000/docs`
- **Banco PostgreSQL 16:** persistido no volume `postgres_data`.

Para parar os containers:

```bash
docker compose down
```

---

## Opção 2 — Deploy em Produção com HTTPS (Render + Vercel)

### 1. Gerar chaves VAPID para Web Push (opcional, recomendado)
No backend local:

```bash
cd backend
.venv/bin/python -m app.scripts.generate_vapid
```

Guarde `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`.

### 2. Backend + PostgreSQL no Render
O arquivo `render.yaml` na raiz já define o serviço Docker (`backend/Dockerfile`) e o banco PostgreSQL (`gridiron-hub-db`):

1. No painel da **Render**, clique em **New > Blueprint** e selecione o repositório `thiagopbraga/nfl-app`.
2. Após criar os serviços, preencha as variáveis opcionais:
   - `CORS_ORIGINS`: URL final do frontend na Vercel (ex.: `https://gridiron-hub.vercel.app`)
   - `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` (geradas no passo 1)
   - `GEMINI_API_KEY` (para resumos/traduções `EN -> PT-BR` via Gemini)
   - `ADMIN_API_KEY` (para proteger `PUT/DELETE /api/v1/broadcasts/overrides/*`)
3. A propriedade `sqlalchemy_database_url` do backend converte automaticamente a string `postgres://` / `postgresql://` da Render para `postgresql+asyncpg://`.

### 3. Frontend PWA na Vercel
1. Atualize `frontend/vercel.json` trocando `https://gridiron-hub-api.onrender.com` pela URL pública real da sua API na Render.
2. Na **Vercel**, importe o repositório configurando **Root Directory** = `frontend` (Framework: `Vite`).
3. Após o deploy, acesse o site via `https://...` no celular/desktop para:
   - Instalar o aplicativo na tela inicial (**Add to Home Screen / Instalar PWA**);
   - Ativar as notificações **Web Push** com o Service Worker funcionando mesmo com o app fechado.

---

## Opção 3 — Deploy em VPS da Hostinger (Docker Compose + Caddy HTTPS)

Para rodar tudo em uma única VPS KVM com **PostgreSQL 16**, **FastAPI**, **Nginx PWA** e **HTTPS automático (Let's Encrypt)** via `Caddyfile` e `docker-compose.prod.yml`, siga o guia completo passo a passo com todos os comandos:

- [Guia completo: VPS Hostinger](./hostinger_vps_deploy.md)
- Scripts prontos: `scripts/deploy-vps.sh` e `scripts/backup-db.sh`
- Template de produção: `.env.prod.example`
- Workflow CI/CD opcional: `.github/workflows/deploy-hostinger.yml`
