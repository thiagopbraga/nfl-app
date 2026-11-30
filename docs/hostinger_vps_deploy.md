# Guia Completo de Deploy — VPS KVM da Hostinger (Gridiron Hub)

Este guia reúne o passo a passo completo e **todos os comandos** para colocar o **Gridiron Hub** em produção numa **VPS KVM da Hostinger** com **Docker Compose**, **PostgreSQL 16 persistente** e **HTTPS automático (Let's Encrypt via Caddy)**.

---

## Pré-requisitos no hPanel da Hostinger

1. **Sistema Operacional da VPS:**
   - No onboarding da VPS no hPanel, escolha **Ubuntu 24.04 LTS** (ou o template **Ubuntu 24.04 com Docker** para pular a Fase 2).
2. **Firewall da Hostinger (hPanel → VPS → Security → Firewall):**
   - Crie/verifique regras liberando entrada TCP/UDP nas portas:
     - `22/tcp` (SSH)
     - `80/tcp` (HTTP / desafio Let's Encrypt)
     - `443/tcp` e `443/udp` (HTTPS / HTTP/3)
3. **DNS do domínio (hPanel → Domínios → Zona DNS, se for usar domínio próprio):**
   - Crie um registro **A** (ex.: `nfl` ou `@`) apontando para o **IPv4 público** da sua VPS.
   - Se a VPS não estiver com IPv6 configurado no Docker, **remova registros `AAAA`** do mesmo subdomínio para não falhar a emissão do certificado SSL.

---

## Fase 1 — Acesso inicial, atualização e segurança da VPS

Conecte como `root` a partir da sua máquina local:

```bash
ssh root@SEU_IP_DA_VPS
```

Dentro da VPS, atualize o sistema, instale utilitários básicos, crie o usuário `deploy` com `sudo`, copie sua chave SSH e configure firewall (`ufw`) + proteção contra força bruta (`fail2ban`):

```bash
apt update && apt upgrade -y
apt install -y ca-certificates curl git ufw fail2ban

# Criar usuario nao-root para gerenciar o deploy
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy

# Copiar a chave SSH autorizada do root para o usuario deploy
mkdir -p /home/deploy/.ssh
cp /root/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /home/deploy/.ssh
chmod 700 /home/deploy/.ssh
chmod 600 /home/deploy/.ssh/authorized_keys

# Firewall local
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

# Ativar Fail2Ban
systemctl enable --now fail2ban
```

---

## Fase 2 — Instalar Docker Engine e Docker Compose v2

*(Pule esta fase se você provisionou a VPS com o template **Docker** da Hostinger. Confira com `docker --version && docker compose version`.)*

```bash
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  tee /etc/apt/sources.list.d/docker.list > /dev/null

apt update
apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Permitir que o usuario deploy rode docker sem sudo
usermod -aG docker deploy
systemctl enable --now docker
```

Saia do `root` e reconecte já como `deploy`:

```bash
exit
ssh deploy@SEU_IP_DA_VPS
```

---

## Fase 3 — Clonar o repositório e configurar o `.env`

```bash
sudo mkdir -p /opt/nfl-app
sudo chown -R deploy:deploy /opt/nfl-app
git clone https://github.com/thiagopbraga/nfl-app.git /opt/nfl-app
cd /opt/nfl-app
cp .env.prod.example .env
```

Gere segredos fortes e preencha o `.env`:

```bash
# Gerar senhas/segredos aleatorios (copie os valores para o .env)
echo "POSTGRES_PASSWORD=$(openssl rand -hex 20)"
echo "JWT_SECRET_KEY=$(openssl rand -hex 32)"
echo "ADMIN_API_KEY=$(openssl rand -hex 24)"

# Editar configuracao final
nano .env
```

Campos principais no `.env`:
- `APP_DOMAIN`: seu domínio (ex.: `nfl.seudominio.com`) — ou `:80` se ainda for testar apenas por IP sem HTTPS.
- `CORS_ORIGINS`: `https://nfl.seudominio.com` (ou `http://SEU_IP_DA_VPS` se testar por IP).
- `POSTGRES_PASSWORD`, `JWT_SECRET_KEY`, `ADMIN_API_KEY`: valores gerados acima.
- `ADMIN_EMAILS`: seu e-mail para liberar curadoria BR na tela `/brasil`.
- `GEMINI_API_KEY`: opcional (já existe tradutor gratuito ativo por padrão).

*(Opcional — Web Push com app fechado via HTTPS)* Gere as chaves VAPID usando o container backend:

```bash
docker compose -f docker-compose.prod.yml run --rm --no-deps backend \
  .venv/bin/python -m app.scripts.generate_vapid
```

Cole `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` no `.env` e ajuste `VAPID_SUBJECT=mailto:seuemail@seudominio.com`.

---

## Fase 4 — Primeiro deploy e verificação

Garanta permissão de execução nos scripts e faça o build + subida dos serviços (`db`, `backend`, `frontend`, `caddy`):

```bash
cd /opt/nfl-app
chmod +x scripts/deploy-vps.sh scripts/backup-db.sh
docker compose -f docker-compose.prod.yml up -d --build
```

Acompanhe o status, logs e saúde da aplicação:

```bash
# Ver estado e healthchecks dos 4 containers
docker compose -f docker-compose.prod.yml ps

# Ver logs de SSL/proxy e API
docker compose -f docker-compose.prod.yml logs -f caddy backend

# Testar API e PWA via dominio (ou IP)
curl -fsS https://nfl.seudominio.com/api/v1/health
curl -I https://nfl.seudominio.com/manifest.webmanifest
```

---

## Alternativa: Deploy visual pelo Docker Manager do hPanel

Se preferir usar a interface gráfica da Hostinger em vez de clonar por SSH:

1. No hPanel, abra **VPS → Gerenciar → Docker Manager → Compose → Compose from URL**.
2. Cole a URL do repositório (`https://github.com/thiagopbraga/nfl-app`) apontando para `docker-compose.prod.yml` (ou `docker-compose.yml` caso use proxy externo / Nginx Proxy Manager).
3. Defina as variáveis de ambiente (`APP_DOMAIN`, `CORS_ORIGINS`, `POSTGRES_PASSWORD`, `JWT_SECRET_KEY`, `ADMIN_EMAILS`) no painel e clique em **Deploy**.

---

## Fase 5 — Atualizações futuras, CI/CD e Backups automáticos

### Atualizar manualmente via SSH

```bash
ssh deploy@SEU_IP_DA_VPS "cd /opt/nfl-app && ./scripts/deploy-vps.sh"
```

### Atualizar via GitHub Actions (`.github/workflows/deploy-hostinger.yml`)

No repositório GitHub em **Settings → Secrets and variables → Actions**:
- **Secrets:** `VPS_HOST` (IP da VPS), `VPS_USER` (`deploy`), `VPS_SSH_KEY` (chave privada SSH autorizada em `/home/deploy/.ssh/authorized_keys`).
- **Variables (opcional):** `VPS_PORT` (`22`), `VPS_APP_DIR` (`/opt/nfl-app`).

Depois, execute **Actions → Deploy to Hostinger VPS → Run workflow** (ou descomente `push: branches: [main]` no workflow).

### Backup diário automático do PostgreSQL (`cron`)

```bash
# Testar backup manual (salva em /opt/nfl-app/backups/ e mantem os ultimos 7)
cd /opt/nfl-app && ./scripts/backup-db.sh

# Agendar todos os dias as 03:30 UTC
(crontab -l 2>/dev/null; echo "30 3 * * * /opt/nfl-app/scripts/backup-db.sh >> /opt/nfl-app/backups/cron.log 2>&1") | crontab -
```

### Restaurar um backup (em caso de emergência)

```bash
gunzip -c /opt/nfl-app/backups/nfl_app_YYYYMMDDTHHMMSSZ.sql.gz | \
  docker compose -f docker-compose.prod.yml exec -T db psql -U nfl -d nfl_app
```

---

## Comandos úteis de operação no dia a dia

```bash
# Reiniciar um servico especifico (ex: backend)
docker compose -f docker-compose.prod.yml restart backend

# Ver uso de CPU/RAM dos containers
docker stats --no-stream

# Derrubar tudo mantendo volumes (banco e certificados SSL intactos)
docker compose -f docker-compose.prod.yml down
```
