# Blueprint Técnico e Plano de Implementação — NFL App (PWA)

Com base nas decisões definidas, este documento detalha a arquitetura completa do projeto **React + TypeScript (PWA)** no frontend e **Python + FastAPI + `nflreadpy`** no backend, cobrindo tanto o MVP quanto todas as funcionalidades diferenciais escolhidas.

> [!NOTE]
> **Atualização técnica importante (`nflverse`):** o pacote legado `nfl_data_py` foi oficialmente descontinuado pela comunidade *nflverse*. Usaremos o seu sucessor oficial **`nflreadpy`** (baseado em `polars`), muito mais rápido e ativamente mantido para as temporadas 2025/2026+.

---

## 1. Stack Tecnológica Definida

### Frontend (`frontend/`)
- **Core:** React 19 + TypeScript + Vite
- **Estilização:** Tailwind CSS v4 + CSS Variables dinâmicas (para o **Tema do Time Favorito** com contraste acessível)
- **Roteamento & Dados:** React Router + TanStack Query (cache inteligente + *polling* automático para jogos ao vivo)
- **Internacionalização (i18n):** `react-i18next` + `i18next-browser-languagedetector` (`pt-BR` e `en-US`) + `date-fns` / `Intl.DateTimeFormat` para fusos horários automáticos
- **PWA & Notificações:** `vite-plugin-pwa` (Manifest, Service Worker, suporte offline básico e receptor de Web Push)
- **Estado Local (sem login no MVP):** Zustand com persistência em `localStorage` (time favorito, modo Sem Spoilers, região BR/US, palpites do Pick'em, preferências de alertas)

### Backend (`backend/`)
- **Core:** Python 3.12+ + **FastAPI** + Pydantic v2
- **Coleta de Dados:**
  - `httpx` (async) para **ESPN Public API** (jogos ao vivo, placares, times, elencos, lesões, notícias) e **Feeds RSS** (`ge`, `ESPN Brasil`, `ProFootball`, `NFL.com`)
  - **`nflreadpy`** (`polars`) para **histórico completo dos últimos anos** (temporadas anteriores, playoffs, Super Bowls, estatísticas e *Head-to-Head*)
- **Banco de Dados & Cache:**
  - **SQLite** via SQLAlchemy 2.0 (async com `aiosqlite`) no MVP — estrutura 100% compatível com migração direta para **PostgreSQL / Supabase** na Fase 2 (quando entrarem contas de usuário)
  - Cache TTL em memória (`cachetools` / camada de serviço) + persistência em banco para histórico e traduções
- **Notificações Web Push (sem login):** `pywebpush` com chaves VAPID (salva apenas a assinatura anônima do navegador + time favorito + preferências)
- **Calendário `.ics`:** geração de arquivo RFC 5545 nativo no backend (`icalendar`)
- **Tradução / Resumo de Notícias (`EN -> PT-BR`):** adaptador plugável (ex.: Gemini API / OpenAI ou tradutor gratuito como fallback) com **cache persistente no banco por artigo** (traduz uma única vez para todos os usuários)

---

## 2. Arquitetura e Fluxo de Dados

```mermaid
flowchart TD
    subgraph Client["Frontend PWA (React + TS + Vite)"]
        UI["Telas: Home, Jogos, Times, Histórico, Notícias, Pick'em, Glossário"]
        Store["Zustand + localStorage (Time Favorito, Sem Spoilers, Idioma, Palpites)"]
        SW["Service Worker (PWA Offline + Web Push)"]
    end

    subgraph API["Backend (Python + FastAPI)"]
        Router["API REST /api/v1/*"]
        Cache["Cache TTL (30s ao vivo / 15m notícias / 1h elencos)"]
        Sync["Jobs de Sincronização (ESPN + RSS + nflreadpy)"]
        Trans["Serviço de Tradução/Resumo EN->PT-BR"]
        Broadcast["Motor Onde Assistir (Regras BR + ESPN US)"]
        Push["Serviço Web Push (VAPID)"]
    end

    subgraph Storage["Persistência"]
        DB["SQLite (MVP) -> PostgreSQL (Fase 2)"]
    end

    subgraph External["Fontes Públicas"]
        ESPN["ESPN Public API"]
        NFLV["nflverse via nflreadpy"]
        RSS["Feeds RSS BR e US"]
        AI["Provedor Tradução / IA (Opcional via .env)"]
    end

    UI --> Router
    Store --> UI
    SW <--> Push
    Router --> Cache
    Cache --> DB
    Sync --> ESPN
    Sync --> NFLV
    Sync --> RSS
    Sync --> Trans
    Trans --> AI
    Sync --> DB
    Router --> Broadcast
    Broadcast --> DB
```

---

## 3. Estrutura de Pastas do Projeto

```text
nfl-app/
├── docs/
│   ├── nfl_app_plan.md              # Planejamento de produto e pesquisa de APIs
│   └── technical_blueprint.md       # Blueprint técnico e plano de sprints
├── backend/
│   ├── app/
│   │   ├── main.py                  # Entrada FastAPI, CORS, lifespan (sync inicial)
│   │   ├── core/
│   │   │   ├── config.py            # Variáveis de ambiente (.env)
│   │   │   ├── database.py          # SQLAlchemy async + SQLite/Postgres
│   │   │   └── cache.py             # Cache TTL por categoria
│   │   ├── models/                  # Tabelas ORM (historical_games, news_cache, push_subs...)
│   │   ├── schemas/                 # Contratos Pydantic (respostas padronizadas)
│   │   ├── services/
│   │   │   ├── espn_client.py       # Scoreboard, summary, teams, roster, injuries, news
│   │   │   ├── nflverse_service.py  # Sincronização histórica via nflreadpy
│   │   │   ├── rss_service.py       # Agregador RSS (BR e EN) + detecção de times
│   │   │   ├── broadcast_service.py # Regras "Onde Assistir" (BR e EUA)
│   │   │   ├── playoff_service.py   # Cálculo de Playoff Picture e Seeds 1-7
│   │   │   ├── translator_service.py# Tradução/resumo EN->PT-BR com cache em banco
│   │   │   ├── calendar_service.py  # Gerador de arquivos .ics
│   │   │   └── push_service.py      # Disparo de alertas Web Push (VAPID)
│   │   ├── data/
│   │   │   ├── teams_meta.json      # Paleta de cores das 32 franquias + metadados
│   │   │   ├── broadcasts_br.json   # Regras e overrides semanais de TV/Streaming BR
│   │   │   └── glossary.json        # Glossário bilíngue (pt-BR / en-US)
│   │   └── api/v1/
│   │       ├── games.py             # /games, /games/{id}, /games/live
│   │       ├── teams.py             # /teams, /teams/{abbr}, /roster, /injuries, /schedule.ics
│   │       ├── history.py           # /history/seasons, /history/superbowls, /history/h2h
│   │       ├── standings.py         # /standings, /playoff-picture
│   │       ├── news.py              # /news, /news/{id}/translate
│   │       ├── glossary.py          # /glossary
│   │       └── push.py              # /push/subscribe, /push/preferences
│   ├── pyproject.toml               # Dependências Python (FastAPI, nflreadpy, httpx...)
│   └── .env.example
│
├── frontend/
│   ├── public/                      # Ícones PWA, manifest assets
│   ├── src/
│   │   ├── app/                     # Router, QueryClientProvider, ThemeProvider
│   │   ├── i18n/
│   │   │   ├── index.ts
│   │   │   └── locales/
│   │   │       ├── pt-BR.json
│   │   │       └── en-US.json
│   │   ├── store/
│   │   │   └── usePreferencesStore.ts # Time favorito, Sem Spoilers, Região, Pick'em
│   │   ├── theme/
│   │   │   └── teamThemes.ts        # Paletas das 32 franquias + aplicação via CSS vars
│   │   ├── services/api.ts          # Cliente HTTP tipado para o FastAPI
│   │   ├── components/              # Navbar, TeamBadge, SpoilerGuard, BroadcastBadges, GameCard
│   │   └── features/
│   │       ├── home/                # Dashboard personalizado ("Meu Time" + jogos + notícias)
│   │       ├── games/               # Scoreboard semanal + Detalhes do jogo (Box Score / Play-by-play)
│   │       ├── teams/               # Diretório de times + Página completa da franquia
│   │       ├── history/             # Temporadas passadas, Super Bowls + Comparador H2H
│   │       ├── playoffs/            # Playoff Picture (Seeds 1-7 AFC/NFC + In the Hunt)
│   │       ├── news/                # Feed bilíngue + filtro por time + resumo/tradução PT-BR
│   │       ├── pickem/              # Bolão / Palpites da Semana + placar de acertos
│   │       └── glossary/            # Glossário interativo e guia para iniciantes
│   ├── package.json
│   └── vite.config.ts               # Proxy /api -> FastAPI + vite-plugin-pwa
│
└── README.md
```

---

## 4. Contrato Principal da API (`/api/v1`)

| Domínio | Endpoint | Descrição |
| :--- | :--- | :--- |
| **Jogos** | `GET /games?season=2026&season_type=2&week=12&region=BR` | Lista jogos da semana com status, placares, horários UTC e badges "Onde Assistir" para a região. |
| **Detalhe do Jogo** | `GET /games/{game_id}?region=BR` | *Box score*, pontuação por quarto, líderes estatísticos, *play-by-play* e onde assistir. |
| **Times** | `GET /teams` | As 32 franquias com divisão, conferência, recorde atual, logos e cores do tema. |
| **Detalhe do Time** | `GET /teams/{abbr}` | Estatísticas da temporada, elenco (*roster*), *injury report*, calendário e próximos jogos. |
| **Calendário `.ics`** | `GET /teams/{abbr}/schedule.ics?season=2026&lang=pt-BR` | Download do calendário completo do time pronto para Google/Apple/Outlook Calendar. |
| **Classificação & Playoffs** | `GET /standings?season=2026` e `GET /playoff-picture?season=2026` | Classificação por divisão/conferência e quadro de *Playoffs* (Seeds 1–7 + *In the Hunt* + confrontos projetados). |
| **Histórico** | `GET /history/seasons?from=2016&to=2025` | Campeões de Super Bowl, MVPs, placares de playoffs e classificações históricas (via `nflreadpy`). |
| **Head-to-Head** | `GET /history/h2h?team_a=KC&team_b=SF&years=10` | Retrospecto direto, placares dos últimos confrontos e comparação ataque vs. defesa na temporada atual. |
| **Notícias** | `GET /news?lang=pt-BR&team=KC&include_en=true` | Feed unificado (ESPN + RSS BR/EN), filtrado por time e idioma. |
| **Tradução/Resumo** | `POST /news/{article_id}/translate` | Retorna título + resumo traduzido para `pt-BR` (usa cache no banco se já foi traduzido antes). |
| **Glossário** | `GET /glossary?lang=pt-BR` | Termos da NFL categorizados (Regras, Posições, Pontuação, Faltas, Playoffs). |
| **Web Push** | `POST /push/subscribe` e `PATCH /push/preferences` | Registra assinatura anônima PWA para alertas de notícias e início de jogo do time favorito. |

---

## 5. Como Cada Funcionalidade Diferencial Vai Funcionar

1. **Modo Sem Spoilers (*Spoiler-Free Mode*):**
   - Botão de acesso rápido no cabeçalho (ícone de olho).
   - Quando ativo, todos os placares de jogos finalizados/em andamento são mascarados por um componente `SpoilerGuard`, e o usuário pode revelar um jogo individual clicando nele. Também sinaliza/oculta manchetes marcadas como *recap/resultado*.
2. **Tema Dinâmico por Time Favorito:**
   - Ao escolher seu time (ex.: Green Bay Packers, Kansas City Chiefs, Philadelphia Eagles), variáveis CSS globais (`--accent-primary`, `--accent-secondary`, `--accent-contrast`) são atualizadas instantaneamente, personalizando destaques, botões ativos, cabeçalho e cards sem prejudicar a legibilidade (modo escuro padrão esportivo com contraste garantido).
3. **Onde Assistir (BR e EUA):**
   - Seletor `BR / US` no topo (auto-detectado pelo idioma/fuso).
   - No **Brasil**: exibe sempre **NFL Game Pass (DAZN)** + emissoras mapeadas pela faixa de horário/regras oficiais (**ESPN / Disney+**, **SporTV / ge TV / Globoplay**, **CazéTV** para jogos especiais) com possibilidade de ajuste rápido via `broadcasts_br.json`.
   - Nos **EUA**: exibe diretamente os canais retornados pela API da ESPN (**CBS, FOX, NBC, ESPN, Prime Video, NFL Network, Peacock**).
4. **Tradução e Resumo Automático (`EN -> PT-BR`):**
   - Notícias vindas de fontes em inglês exibem um botão **"Traduzir / Resumir em PT-BR"**.
   - Se houver uma chave de API configurada no `.env` (ex.: `GEMINI_API_KEY`), gera um resumo fiel em português com 3 pontos-chave; caso não haja chave configurada, faz fallback gracioso para tradução leve ou abre a matéria original. O resultado fica salvo no SQLite para respostas instantâneas.
5. **Bolão / Palpites da Semana (*Pick'em*):**
   - O usuário clica no time vencedor previsto em cada jogo ainda não iniciado da semana.
   - Os palpites ficam salvos localmente (`localStorage`) e, assim que os jogos terminam, o app calcula automaticamente sua pontuação semanal e aproveitamento na temporada (`acertos / total`, `%`, sequência atual) — além de gerar um resumo compartilhável ("Meus palpites da Semana X") para mandar no WhatsApp/X. Na Fase 2, basta sincronizar essa estrutura com o banco de usuários para criar ligas entre amigos.
6. **Glossário + Exportação `.ics`:**
   - Glossário pesquisável e filtrável por categoria com exemplos práticos em `pt-BR` e `en-US`.
   - Botão "Adicionar ao Calendário" tanto por jogo individual quanto para a temporada inteira do time favorito.

---

## 6. Plano de Execução em Sprints

- **Sprint 1 — Fundação, i18n, Tema e Scoreboard Real**
  - Setup completo do `backend/` (FastAPI + SQLite + ESPN Client + Broadcast Service BR/US) e `frontend/` (Vite + React + TS + Tailwind + PWA + `i18n` `pt-BR`/`en-US`).
  - Layout responsivo + seletor de idioma + seletor de região (`BR`/`US`) + seletor de **Time Favorito** com **Tema Dinâmico** e **Modo Sem Spoilers**.
  - Tela **Home** ("Meu Time" + jogos da semana + manchetes) e **Central de Jogos** com **Onde Assistir** e detalhes completos da partida.
- **Sprint 2 — Times, Notícias Bilíngues e Tradução**
  - Diretório das 32 franquias + Página completa do time (elenco, *injury report*, estatísticas, calendário e botão **Exportar `.ics`**).
  - Agregador de **Notícias** (ESPN + RSS BR/EN) filtrado por time favorito + recurso de **Tradução/Resumo EN -> PT-BR** com cache no banco.
- **Sprint 3 — Histórico (`nflreadpy`), Playoffs e Head-to-Head**
  - Integração com **`nflreadpy`** sincronizando histórico dos últimos 10 anos no banco local.
  - Tela de **Histórico** (temporadas passadas, campeões de Super Bowl, campanhas) + **Comparador Head-to-Head** entre dois times.
  - Tela de **Classificação & Playoff Picture** (Seeds 1–7 AFC/NFC + *In the Hunt*).
- **Sprint 4 — Pick'em, Glossário e Web Push PWA**
  - **Bolão / Palpites da Semana (*Pick'em*)** com pontuação automática e resumo compartilhável.
  - **Glossário Interativo** bilíngue para iniciantes.
  - Configuração final do **PWA + Web Push** (notificações de notícias e lembrete de jogos do time favorito).
