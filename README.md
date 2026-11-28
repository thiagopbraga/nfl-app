# Gridiron Hub — NFL App (PWA)

Aplicativo web responsivo e PWA para acompanhar **jogos da NFL**, **histórico das últimas temporadas**, **dados completos das 32 franquias**, **notícias bilíngues (`pt-BR` e `en-US`)** e **onde assistir cada partida** no Brasil e nos Estados Unidos.

> **English summary:** Responsive PWA & FastAPI backend for NFL live/scheduled games, historical seasons, 32 team profiles, bilingual news (`pt-BR` / `en-US`), favorite team dynamic theming, Spoiler-Free mode, and regional broadcast info (`BR` / `US`).

---

## Documentação

- [Planejamento de Produto & Pesquisa de APIs](docs/nfl_app_plan.md)
- [Blueprint Técnico & Arquitetura](docs/technical_blueprint.md)

---

## Arquitetura

- **Frontend (`frontend/`)**: React + TypeScript + Vite + Tailwind CSS v4 + `vite-plugin-pwa` + `react-i18next` (`pt-BR` / `en-US`) + TanStack Query + Zustand.
- **Backend (`backend/`)**: Python + FastAPI + Pydantic v2 + SQLAlchemy (SQLite no MVP) + `httpx` + `cachetools` + `nflreadpy` (histórico *nflverse*).

---

## Roadmap em 6 Tasks

1. **Task 1:** Inicialização do repositório e commit da documentação inicial.
2. **Task 2:** Fundação do Backend (`FastAPI`, cliente ESPN, motor "Onde Assistir" BR/US, cache TTL, SQLite).
3. **Task 3:** Fundação do Frontend PWA (`pt-BR`/`en-US`, Tema Dinâmico do time favorito, Modo Sem Spoilers, Home, Scoreboard e Detalhes do Jogo).
4. **Task 4:** Páginas completas de Times (elenco, lesões, calendário `.ics`) e agregador de Notícias bilíngues com tradução/resumo `EN -> PT-BR`.
5. **Task 5:** Histórico multi-temporada (`nflreadpy`), Classificação, *Playoff Picture* e Comparador *Head-to-Head*.
6. **Task 6:** Bolão / Palpites da Semana (*Pick'em*), Glossário interativo e Web Push PWA.

---

## Execução Local (WSL / Linux)

### 1. Backend (FastAPI)

Usando `uv` (recomendado no WSL/Linux):

```bash
cd backend
uv venv .venv --python python3
uv pip install --python .venv/bin/python -r requirements.txt
cp .env.example .env
.venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Alternativa padrão com `venv` + `pip` (requer `python3-venv` instalado):

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Documentação interativa da API (Swagger): `http://127.0.0.1:8000/docs`

Rodar testes automatizados do backend:

```bash
cd backend
.venv/bin/pytest -v
```

### 2. Frontend (Vite + React PWA)

```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Acesse no navegador: `http://127.0.0.1:5173`

Rodar testes automatizados do frontend:

```bash
cd frontend
npm run test
```

### 3. Docker Compose (PostgreSQL + FastAPI + Nginx PWA)

```bash
docker compose up --build -d
```

- Frontend PWA: `http://localhost:8080`
- Backend Swagger: `http://localhost:8000/docs`

Para deploy em produção com HTTPS (**Render + Vercel**), consulte [docs/deploy_guide.md](docs/deploy_guide.md).

---

## Principais Funcionalidades Implementadas

- **Central de Jogos & Detalhes:** placares ao vivo/agendados/finalizados, filtro por temporada/semana/fase, *box score*, *linescore* por quarto, *scoring plays* e **Highlights**.
- **Onde Assistir (BR e EUA):** badges e links adaptados para **Brasil** (*NFL Game Pass / DAZN*, *ESPN / Disney+*, *SporTV / ge TV*, *CazéTV*) e **EUA** (*CBS*, *FOX*, *NBC*, *ESPN*, *Prime Video*, etc.), com curadoria semanal em `/brasil`.
- **32 Franquias Completas:** página individual com calendário, elenco filtrável por unidade, *injury report*, estatísticas e exportação `.ics`.
- **Notícias Bilíngues + Tradução/Resumo:** feeds ESPN + RSS (`ge`, `ESPN Brasil`, `ProFootballRumors`) com botão **Traduzir / Resumir em PT-BR** em cache SQLite.
- **Histórico (`nflreadpy`) & Playoffs:** Super Bowls, campanhas passadas, comparador *Head-to-Head* e *Playoff Picture* (Seeds 1–7 + *In the Hunt*).
- **Contas JWT, Social Pick'em & Engajamento:** contas de usuário, ligas privadas entre amigos com ranking, `i18n` (`pt-BR` / `en-US`), tema dinâmico do time favorito, **Modo Sem Spoilers**, **Glossário bilíngue**, **NFL Brasil** e worker automático de **Web Push PWA**.
