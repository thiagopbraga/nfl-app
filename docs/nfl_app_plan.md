# Planejamento — Aplicativo de Notícias e Acompanhamento da NFL

Este documento reúne a pesquisa de APIs públicas disponíveis, o desenho das funcionalidades essenciais, sugestões de recursos diferenciais, a estratégia de internacionalização (`pt-BR` e `en-US`) e a arquitetura recomendada para o projeto.

---

## 1. Pesquisa de APIs Públicas para Dados da NFL

A NFL não possui uma API oficial pública gratuita (provedores oficiais como Sportradar e SportsDataIO são pagos e voltados ao mercado corporativo). Porém, existe um ecossistema sólido de **APIs públicas gratuitas e repositórios abertos** que atendem muito bem todos os requisitos do app quando combinados.

### Comparativo das principais fontes

| Fonte | Custo / Chave | Pontos Fortes | Limitações | Uso Recomendado no App |
| :--- | :--- | :--- | :--- | :--- |
| **ESPN Hidden API** (`site.api.espn.com` e `sports.core.api.espn.com`) | Gratuita, **sem API key** | Placares ao vivo, calendário completo, detalhes do jogo (*box score*, *play-by-play*), times, elencos, notícias e campo `broadcasts`. Aceita `?lang=pt&region=br`. | Não oficial (contratos podem mudar sem aviso); exige **cache no backend** para evitar bloqueio por excesso de requisições. | **Fonte principal** de jogos, placares ao vivo, times, elencos e notícias (EN e PT). |
| **nflverse** (`nflreadpy` / datasets GitHub) | 100% gratuita, open-source | Dados históricos desde **1999**, estatísticas avançadas, elencos antigos, resultados de temporadas anteriores, lesões e draft. | Não é uma API REST em tempo real (é um repositório atualizado após os jogos). | **Histórico dos últimos anos**, estatísticas históricas e análises profundas. |
| **Sleeper API** (`api.sleeper.app`) | Gratuita, **sem API key** | Estado atual da temporada/semana, banco completo de jogadores, status de lesão e *depth/trending*. Até ~1.000 req/min. | Focada em *Fantasy Football*; não traz placares detalhados de jogos nem notícias editoriais. | Complemento para status de jogadores e tendências (*trending players*). |
| **BallDontLie (NFL)** | Freemium (API key gratuita) | API REST oficial e documentada (times, jogadores, jogos, estatísticas). | Plano gratuito tem limite de requisições e restringe endpoints avançados. | Alternativa oficial de *fallback* ou migração futura. |
| **API-Sports (American Football)** | Freemium (API key gratuita) | REST padronizada com jogos, classificação e times. | Plano gratuito limitado a **100 requisições/dia** e acesso restrito a temporadas recentes. | Apenas backup pontual (limite baixo para produção). |
| **TheSportsDB** | Freemium | Bom acervo visual (escudos, banners, fotos de estádios e uniformes). | Dados ao vivo são pagos. | Enriquecimento visual de páginas de times/estádios (opcional). |
| **Feeds RSS (PT-BR e EN)** | Gratuitos | Notícias em português de veículos brasileiros (*ge*, *ESPN Brasil*, *ProFootball*) + veículos dos EUA (*NFL.com*, *ESPN*, *PFF*). | Requer normalização (parser RSS -> JSON) e associação de tags aos times. | **Agregador de notícias bilíngue** rico, complementando a API da ESPN. |

### Principais endpoints da ESPN API (testados pela comunidade)

- **Jogos e placares da semana:**  
  `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=1&lang=pt&region=br`  
  *(seasontype: `1` = Pré-temporada, `2` = Temporada Regular, `3` = Playoffs)*
- **Histórico por data/temporada:**  
  `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=2024` (ou intervalos `YYYYMMDD-YYYYMMDD`)
- **Resumo completo do jogo (*box score*, estatísticas, *play-by-play* e transmissões):**  
  `https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event={EVENT_ID}`
- **Todos os times / Detalhes e elenco de um time:**  
  `https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams`  
  `https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/{TEAM_ID}`
- **Notícias gerais ou filtradas por time:**  
  `https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?lang=pt&region=br&limit=20`  
  `https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?team={TEAM_ID}`

> [!IMPORTANT]
> **Estratégia essencial para "Onde Assistir" (Brasil vs. EUA):**
> O campo `broadcasts` da API da ESPN é excelente para os **EUA** (CBS, FOX, NBC, ESPN, Prime Video, NFL Network, Peacock), mas **nem sempre cobre todas as transmissões brasileiras** de forma completa.
>
> **Solução recomendada:**
> 1. Exibir automaticamente os canais retornados pela API (para a região EUA / `en-US` ou quando disponível para BR).
> 2. Criar uma **camada de regras/curadoria para o Brasil**:
>    - **Todos os jogos:** sempre indicar **NFL Game Pass (DAZN)** como opção universal no Brasil.
>    - **Jogos de Horário Nobre (TNF, SNF, MNF) e destaques:** mapear para **ESPN / Disney+** e **SporTV / Globoplay / ge TV** conforme os direitos da temporada.
>    - **Jogos especiais / internacionais / YouTube:** permitir destacar **CazéTV** ou transmissões abertas via um arquivo de configuração leve (JSON/tabela no banco) fácil de atualizar a cada semana.

---

## 2. Arquitetura Recomendada

Para evitar bloqueios nas APIs externas, garantir velocidade para os usuários e unificar notícias + histórico + onde assistir, o ideal é adotar uma **camada intermediária (Backend / BFF com cache)** em vez de chamar as APIs diretamente do navegador/app.

```mermaid
flowchart TD
    Client["App Web / Mobile (i18n: pt-BR / en-US)"] --> API["Backend / BFF (API própria + Cache)"]
    API --> Cache["Cache (Redis ou em memória / ISR)"]
    API --> DB["Banco de Dados (PostgreSQL / SQLite)"]
    API --> ESPN["ESPN Public API (Jogos, Times, Notícias)"]
    API --> NFLVerse["nflverse Sync Job (Histórico dos últimos anos)"]
    API --> RSS["Feeds RSS PT-BR e EN (Notícias locais)"]
    DB --> Broadcasts["Mapa Onde Assistir (Regras BR / EUA)"]
    DB --> Users["Preferências, Time Favorito e Alertas"]
```

### Estratégia de Cache (essencial)
- **Jogos ao vivo:** cache curto de **30 a 60 segundos**.
- **Calendário / Classificação / Elencos:** cache de **15 a 60 minutos**.
- **Notícias:** sincronização a cada **10 a 15 minutos**.
- **Histórico de temporadas anteriores (2015–2025):** importado **uma única vez** para o banco de dados (zero requisições externas durante a navegação do usuário).

---

## 3. Escopo das Funcionalidades Essenciais (MVP)

### 3.1. Central de Jogos (*Scoreboard* & Calendário)
- Lista de todos os jogos da semana atual agrupados por dia (quinta, domingo 1º horário, domingo 2º horário, SNF, MNF).
- Seletor de **Temporada** (ex.: 2026 até últimos 5–10 anos), **Fase** (Pré-temporada, Regular, Playoffs) e **Semana**.
- Status em tempo real: agendado (horário convertido para o fuso do usuário), ao vivo (quarto, relógio, posse de bola, descida e jardas) e finalizado.
- Tela de detalhes do jogo: placar por quarto, líderes estatísticos, estatísticas do time, *play-by-play* resumido e bloco **"Onde Assistir"**.

### 3.2. Histórico dos Últimos Anos
- Navegação pelas últimas 5 a 10 temporadas completas:
  - Classificação final por Conferência (AFC/NFC) e Divisão.
  - Chaveamento e resultados dos **Playoffs** e **Super Bowl** de cada ano.
  - Histórico de campanhas de cada franquia (vitórias, derrotas, título de divisão, chegadas aos playoffs).
  - Histórico de confrontos diretos (*Head-to-Head*) entre dois times nos últimos anos.

### 3.3. Página de Dados de Cada Time (32 Franquias)
- Identidade visual do time (escudo, cores oficiais, cidade, estádio, conferência e divisão).
- Campanha atual, posição na divisão/conferência e sequência (*streak*).
- Próximos jogos e resultados recentes na temporada.
- **Elenco (*Roster*)** filtrável por unidade (Ataque, Defesa, Special Teams) e posição.
- **Relatório de Lesões (*Injury Report*)** atualizado.
- Estatísticas coletivas da temporada (pontos marcados/sofridos, jardas aéreas/terrestres, *turnovers*).
- Aba dedicada de **Notícias do Time**.

### 3.4. Time Favorito & Feed Personalizado
- Onboarding rápido ou botão de estrela para escolher 1 time principal (e opcionalmente times secundários para acompanhar).
- **Widget "Meu Time" no topo da Home:** mostra imediatamente o próximo jogo (com contagem regressiva e onde assistir) ou o placar ao vivo, além do último resultado.
- **Feed "Meu Time":** filtra notícias, movimentações e atualizações focadas na franquia favoritada.
- **Notificações / Alertas:**
  - Novas notícias do time favorito.
  - Lembrete antes do kickoff (ex.: 30 min antes).
  - Início da partida e placar final.

### 3.5. Onde Assistir (*Where to Watch*)
- Seletor de região (**Brasil** ou **Estados Unidos** — detectado automaticamente pelo idioma/timezone, mas alterável manualmente).
- Badges claros dos canais/streamings em cada card de jogo (ex.: *ESPN*, *Disney+*, *DAZN / NFL Game Pass*, *SporTV / ge TV*, *CazéTV* no BR; *CBS*, *FOX*, *NBC*, *Prime Video* nos EUA).
- Link direto ou instrução rápida de acesso para a plataforma de transmissão.

### 3.6. Internacionalização (`i18n`: Português-BR e Inglês)
- Troca instantânea de idioma (`pt-BR` <-> `en-US`) sem perder o estado da navegação.
- **Adaptação além da tradução literal:**
  - **Datas e horários:** formato 24h e fuso de Brasília (`BRT`) em `pt-BR` vs. formato 12h (`ET`) em `en-US` (sempre respeitando o fuso real do navegador/dispositivo).
  - **Termos da NFL:** manter termos consagrados em inglês quando apropriado (*Touchdown*, *Playoffs*, *Quarterback*, *Wild Card*) e traduzir rótulos de interface (*Temporada Regular*, *Semana 12*, *Finalizado*, *Lesionados*).
  - **Notícias por idioma:** priorizar fontes em português (ESPN Brasil + RSS BR) quando em `pt-BR` (com opção de exibir notícias em inglês marcadas com badge `EN`), e fontes em inglês quando em `en-US`.

---

## 4. Dicas de Funcionalidades Diferenciais

Ideias pensadas especialmente para encantar fãs da NFL (com atenção especial ao público brasileiro e internacional):

### Alto Impacto / Baixo Esforço (Ótimas para Fase 1–2)
1. **Modo "Sem Spoilers" (*Spoiler-Free Mode*):**
   - Muito pedido por fãs no Brasil que não conseguem ver o *Sunday Night* ou *Monday Night* de madrugada e assistem à reprise no dia seguinte. Oculta placares e manchetes com resultados até o usuário clicar em "Revelar".
2. **Tema Dinâmico do Time Favorito:**
   - A interface adapta cores de destaque, cabeçalho e badges às cores oficiais da franquia escolhida pelo usuário (ex.: verde e amarelo para Packers, vermelho e dourado para 49ers/Chiefs).
3. **Adicionar Jogos ao Calendário:**
   - Botão "Exportar calendário do meu time" (`.ics` / Google Calendar / Apple Calendar) já no fuso horário correto do usuário.
4. **Glossário & Guia Rápido para Iniciantes:**
   - Seção interativa explicando regras, posições, pontuações, faltas e formato dos playoffs — excelente para quem está começando a acompanhar NFL no Brasil.
5. **Painel de *Playoff Picture*:**
   - Visualização clara de quem está classificado hoje (Seeds 1 a 7 de cada conferência), quem está "na bolha" (*In the Hunt*) e probabilidades/cenários de classificação.

### Engajamento & Comunidade (Fase 2–3)
6. **Bolão / Palpites da Semana (*Pick'em*):**
   - O usuário palpita nos vencedores da semana, acumula pontos e pode comparar desempenho com amigos ou no ranking geral.
7. **Comparador de Times (*Matchup / Head-to-Head*):**
   - Selecionar quaisquer 2 times para comparar ataque vs. defesa na temporada atual e o retrospecto histórico entre eles.
8. **Resumo Inteligente de Notícias e Jogos (IA):**
   - Tradução e resumo automático em `pt-BR` de notícias importantes publicadas apenas em inglês (ex.: *breaking news* de trocas e lesões), permitindo que o fã brasileiro leia tudo em português segundos após sair nos EUA.
9. **Integração com Highlights Oficiais:**
   - Em jogos finalizados, exibir um botão/card direto para os melhores momentos oficiais da NFL no YouTube.
10. **Rastreador de Brasileiros na NFL:**
    - Destaque opcional acompanhando jogadores brasileiros na liga (como Cairo Santos) e jogos internacionais da NFL (como o jogo em São Paulo).

---

## 5. Roadmap Sugerido por Fases

- **Fase 1 — Fundação & MVP Funcional**
  - Setup do projeto com `i18n` (`pt-BR` / `en-US`) e arquitetura de cache/API.
  - Scoreboard completo da temporada atual + detalhes do jogo + bloco "Onde Assistir" (BR e EUA).
  - Lista das 32 equipes com página completa de cada time (elenco, stats, calendário, lesões).
  - Seleção de time favorito (inicialmente salvo localmente ou com conta de usuário) + tema dinâmico.
  - Feed de notícias geral e filtrado pelo time favorito.
- **Fase 2 — Histórico & Experiência Completa**
  - Ingestão de dados históricos (últimos 5–10 anos via ESPN + `nflverse`): classificações, playoffs, Super Bowls e histórico de confrontos.
  - Modo "Sem Spoilers" e exportação de calendário (`.ics`).
  - Contas de usuário + notificações push/e-mail configuráveis.
  - *Playoff Picture* e comparador de times.
- **Fase 3 — Diferenciais & Engajamento**
  - Palpites da semana (*Pick'em*).
  - Tradução/resumo automático de notícias `EN -> PT-BR`.
  - Glossário interativo e highlights de jogos.
