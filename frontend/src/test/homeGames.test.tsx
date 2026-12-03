import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeaturedGameCard } from "../components/FeaturedGameCard";
import { HomePage } from "../features/home/HomePage";
import i18n from "../i18n";
import * as api from "../services/api";
import { usePreferencesStore } from "../store/usePreferencesStore";
import type { GameCard, ScoreboardResponse } from "../types/nfl";
import {
  buildHomeGamesView,
  getNextWeekTarget,
  isGameVisibleOnHome,
  shouldLoadNextWeek,
} from "../utils/homeGames";

function makeGame(overrides: Partial<GameCard> & { id: string }): GameCard {
  const awayAbbr = overrides.away?.team_abbr ?? "BUF";
  const homeAbbr = overrides.home?.team_abbr ?? "KC";
  return {
    season: 2026,
    season_type: 2,
    week: 12,
    date_utc: "2026-11-29T18:00:00Z",
    name: `${awayAbbr} at ${homeAbbr}`,
    short_name: `${awayAbbr} @ ${homeAbbr}`,
    status_state: "pre",
    status_detail: "Scheduled",
    period: null,
    clock: null,
    venue: "Arrowhead Stadium",
    city: "Kansas City",
    away: {
      team_abbr: awayAbbr,
      team_name: `${awayAbbr} Team`,
      short_name: awayAbbr,
      logo_url: `https://example.com/${awayAbbr.toLowerCase()}.png`,
      home_away: "away",
      score: null,
      record: "7-4",
      winner: false,
      primary_color: "#00338D",
      ...overrides.away,
    },
    home: {
      team_abbr: homeAbbr,
      team_name: `${homeAbbr} Team`,
      short_name: homeAbbr,
      logo_url: `https://example.com/${homeAbbr.toLowerCase()}.png`,
      home_away: "home",
      score: null,
      record: "8-3",
      winner: false,
      primary_color: "#E31837",
      ...overrides.home,
    },
    broadcasts: [
      {
        id: "dazn_gamepass",
        name: "NFL Game Pass (DAZN)",
        type: "streaming",
        url: "https://www.dazn.com",
        note: "Todos os jogos",
        region: "BR",
      },
    ],
    ...overrides,
  };
}

function makeScoreboard(overrides: Partial<ScoreboardResponse>): ScoreboardResponse {
  return {
    season: 2026,
    season_type: 2,
    week: 12,
    region: "BR",
    available_weeks: [
      { week: 11, label: "Week 11" },
      { week: 12, label: "Week 12" },
      { week: 13, label: "Week 13" },
      { week: 18, label: "Week 18" },
    ],
    games: [],
    ...overrides,
  };
}

describe("homeGames utilities", () => {
  it("keeps today's post/in/pre games, future games, and live games from yesterday while hiding previous days' post games", () => {
    const now = new Date(2026, 10, 29, 19, 0, 0); // Local Sunday Nov 29, 2026 19:00

    const todayFinal = makeGame({
      id: "today-post",
      date_utc: new Date(2026, 10, 29, 13, 0, 0).toISOString(),
      status_state: "post",
      status_detail: "FIM",
    });
    const todayLive = makeGame({
      id: "today-in",
      date_utc: new Date(2026, 10, 29, 17, 25, 0).toISOString(),
      status_state: "in",
      status_detail: "Q3 05:10",
    });
    const todayScheduled = makeGame({
      id: "today-pre",
      date_utc: new Date(2026, 10, 29, 22, 20, 0).toISOString(),
      status_state: "pre",
    });
    const futureGame = makeGame({
      id: "future-pre",
      date_utc: new Date(2026, 10, 30, 22, 15, 0).toISOString(),
      status_state: "pre",
    });
    const yesterdayLive = makeGame({
      id: "yesterday-in",
      date_utc: new Date(2026, 10, 28, 23, 30, 0).toISOString(),
      status_state: "in",
      status_detail: "OT",
    });
    const yesterdayFinal = makeGame({
      id: "yesterday-post",
      date_utc: new Date(2026, 10, 28, 20, 0, 0).toISOString(),
      status_state: "post",
      status_detail: "FIM",
    });
    const thursdayFinal = makeGame({
      id: "thursday-post",
      date_utc: new Date(2026, 10, 26, 22, 15, 0).toISOString(),
      status_state: "post",
      status_detail: "FIM",
    });

    expect(isGameVisibleOnHome(todayFinal, now)).toBe(true);
    expect(isGameVisibleOnHome(todayLive, now)).toBe(true);
    expect(isGameVisibleOnHome(todayScheduled, now)).toBe(true);
    expect(isGameVisibleOnHome(futureGame, now)).toBe(true);
    expect(isGameVisibleOnHome(yesterdayLive, now)).toBe(true);
    expect(isGameVisibleOnHome(yesterdayFinal, now)).toBe(false);
    expect(isGameVisibleOnHome(thursdayFinal, now)).toBe(false);
  });

  it("computes getNextWeekTarget across regular season, postseason, and preseason transitions", () => {
    expect(
      getNextWeekTarget(
        makeScoreboard({
          season: 2026,
          season_type: 2,
          week: 12,
          available_weeks: [
            { week: 12, label: "Week 12" },
            { week: 13, label: "Week 13" },
          ],
        })
      )
    ).toEqual({ season: 2026, season_type: 2, week: 13 });

    expect(
      getNextWeekTarget(
        makeScoreboard({
          season: 2026,
          season_type: 2,
          week: 18,
          available_weeks: [{ week: 18, label: "Week 18" }],
        })
      )
    ).toEqual({ season: 2026, season_type: 3, week: 1 });

    expect(
      getNextWeekTarget(
        makeScoreboard({
          season: 2026,
          season_type: 3,
          week: 3,
          available_weeks: [
            { week: 1, label: "Wild Card" },
            { week: 2, label: "Divisional" },
            { week: 3, label: "Conference" },
            { week: 5, label: "Super Bowl" },
          ],
        })
      )
    ).toEqual({ season: 2026, season_type: 3, week: 5 });

    expect(
      getNextWeekTarget(
        makeScoreboard({
          season: 2026,
          season_type: 3,
          week: 5,
          available_weeks: [{ week: 5, label: "Super Bowl" }],
        })
      )
    ).toBeNull();

    expect(
      getNextWeekTarget(
        makeScoreboard({
          season: 2026,
          season_type: 1,
          week: 4,
          available_weeks: [{ week: 4, label: "Preseason Week 4" }],
        })
      )
    ).toEqual({ season: 2026, season_type: 2, week: 1 });
  });

  it("rolls over to next week on Tuesday after Week 12 finishes, featuring TNF and showing all remaining Week 13 games", () => {
    const tuesdayNow = new Date(2026, 11, 1, 14, 49, 0); // Tuesday Dec 1, 2026 local

    const week12 = makeScoreboard({
      week: 12,
      games: [
        makeGame({
          id: "w12-sun",
          week: 12,
          date_utc: new Date(2026, 10, 29, 15, 0, 0).toISOString(),
          status_state: "post",
          status_detail: "FIM",
        }),
        makeGame({
          id: "w12-mnf",
          week: 12,
          date_utc: new Date(2026, 10, 30, 22, 15, 0).toISOString(),
          status_state: "post",
          status_detail: "FIM",
        }),
      ],
    });

    expect(shouldLoadNextWeek(week12, tuesdayNow)).toBe(true);

    const w13Tnf = makeGame({
      id: "w13-tnf",
      week: 13,
      date_utc: "2026-12-04T01:15:00Z", // Thu Dec 3 20:15 ET
      status_state: "pre",
      away: {
        team_abbr: "DAL",
        team_name: "Dallas Cowboys",
        short_name: "Cowboys",
        logo_url: "https://example.com/dal.png",
        home_away: "away",
        score: null,
        record: "6-6",
        winner: false,
        primary_color: "#003594",
      },
      home: {
        team_abbr: "DET",
        team_name: "Detroit Lions",
        short_name: "Lions",
        logo_url: "https://example.com/det.png",
        home_away: "home",
        score: null,
        record: "9-3",
        winner: false,
        primary_color: "#0076B6",
      },
    });

    const w13SundayGames = Array.from({ length: 10 }, (_, idx) =>
      makeGame({
        id: `w13-sun-${idx + 1}`,
        week: 13,
        date_utc: `2026-12-06T${idx < 6 ? "18:00" : "21:25"}:00Z`,
        status_state: "pre",
      })
    );

    const week13 = makeScoreboard({
      week: 13,
      games: [...w13SundayGames, w13Tnf],
    });

    const view = buildHomeGamesView(week12, week13, tuesdayNow);
    expect(view.isNextWeekPreview).toBe(true);
    expect(view.activeScoreboard?.week).toBe(13);
    expect(view.featuredGame?.id).toBe("w13-tnf");
    expect(view.featuredKind).toBe("tnf");
    expect(view.gridGames).toHaveLength(10);
    expect(view.gridGames.some((g) => g.id === "w13-tnf")).toBe(false);
    expect(view.gridGames.some((g) => g.week === 12)).toBe(false);
  });

  it("keeps TNF featured on Wednesday when ESPN already rolled over to Week 13", () => {
    const wednesdayNow = new Date(2026, 11, 2, 12, 0, 0); // Wednesday Dec 2, 2026

    const w13Tnf = makeGame({
      id: "w13-tnf",
      week: 13,
      date_utc: "2026-12-04T01:15:00Z", // Thu Dec 3 20:15 ET
      status_state: "pre",
    });
    const w13Sun = makeGame({
      id: "w13-sun",
      week: 13,
      date_utc: "2026-12-06T18:00:00Z",
      status_state: "pre",
    });

    const week13 = makeScoreboard({
      week: 13,
      games: [w13Sun, w13Tnf],
    });

    expect(shouldLoadNextWeek(week13, wednesdayNow)).toBe(false);
    const view = buildHomeGamesView(week13, undefined, wednesdayNow);
    expect(view.isNextWeekPreview).toBe(false);
    expect(view.featuredGame?.id).toBe("w13-tnf");
    expect(view.featuredKind).toBe("tnf");
    expect(view.gridGames.map((g) => g.id)).toEqual(["w13-sun"]);
  });

  it("does not roll over on Monday when MNF finished today locally and hides Sunday's games", () => {
    const mondayNow = new Date(2026, 10, 30, 23, 50, 0); // Monday Nov 30, 2026 23:50 local
    const sunPost = makeGame({
      id: "w12-sun",
      week: 12,
      date_utc: new Date(2026, 10, 29, 15, 0, 0).toISOString(),
      status_state: "post",
    });
    const mnfPostToday = makeGame({
      id: "w12-mnf",
      week: 12,
      date_utc: new Date(2026, 10, 30, 20, 15, 0).toISOString(),
      status_state: "post",
    });

    const week12 = makeScoreboard({ week: 12, games: [sunPost, mnfPostToday] });
    expect(shouldLoadNextWeek(week12, mondayNow)).toBe(false);

    const view = buildHomeGamesView(week12, undefined, mondayNow);
    expect(view.gridGames.map((g) => g.id)).toEqual(["w12-mnf"]);
    expect(view.hiddenPastGamesCount).toBe(1);
  });

  it("hides Thursday TNF on Sunday, keeps today's Final game, and prioritizes live then scheduled then final", () => {
    const sundayNow = new Date(2026, 10, 29, 17, 30, 0); // Sunday Nov 29, 2026 17:30 local
    const tnfPost = makeGame({
      id: "w12-tnf",
      week: 12,
      date_utc: new Date(2026, 10, 26, 22, 15, 0).toISOString(),
      status_state: "post",
    });
    const sunEarlyPost = makeGame({
      id: "w12-sun-early",
      week: 12,
      date_utc: new Date(2026, 10, 29, 13, 0, 0).toISOString(),
      status_state: "post",
    });
    const sunAfternoonLive = makeGame({
      id: "w12-sun-live",
      week: 12,
      date_utc: new Date(2026, 10, 29, 16, 25, 0).toISOString(),
      status_state: "in",
    });
    const snfPre = makeGame({
      id: "w12-snf",
      week: 12,
      date_utc: new Date(2026, 10, 29, 22, 20, 0).toISOString(),
      status_state: "pre",
    });
    const mnfPre = makeGame({
      id: "w12-mnf",
      week: 12,
      date_utc: new Date(2026, 10, 30, 22, 15, 0).toISOString(),
      status_state: "pre",
    });

    const week12 = makeScoreboard({
      week: 12,
      games: [tnfPost, sunEarlyPost, sunAfternoonLive, snfPre, mnfPre],
    });

    const view = buildHomeGamesView(week12, undefined, sundayNow);
    expect(view.featuredGame).toBeNull();
    expect(view.gridGames.map((g) => g.id)).toEqual([
      "w12-sun-live",
      "w12-snf",
      "w12-mnf",
      "w12-sun-early",
    ]);
  });

  it("features the earliest upcoming game as next_game on Tuesday rollover when next week has no Thursday game", () => {
    const tuesdayNow = new Date(2026, 11, 29, 12, 0, 0); // Tuesday Dec 29, 2026
    const week17 = makeScoreboard({
      week: 17,
      available_weeks: [
        { week: 17, label: "Week 17" },
        { week: 18, label: "Week 18" },
      ],
      games: [
        makeGame({
          id: "w17-mnf",
          week: 17,
          date_utc: new Date(2026, 11, 28, 22, 15, 0).toISOString(),
          status_state: "post",
        }),
      ],
    });
    const week18 = makeScoreboard({
      week: 18,
      available_weeks: [
        { week: 17, label: "Week 17" },
        { week: 18, label: "Week 18" },
      ],
      games: [
        makeGame({
          id: "w18-sun",
          week: 18,
          date_utc: "2027-01-03T18:00:00Z", // Sunday
          status_state: "pre",
        }),
        makeGame({
          id: "w18-sat",
          week: 18,
          date_utc: "2027-01-02T21:30:00Z", // Saturday
          status_state: "pre",
        }),
      ],
    });

    const view = buildHomeGamesView(week17, week18, tuesdayNow);
    expect(view.isNextWeekPreview).toBe(true);
    expect(view.featuredGame?.id).toBe("w18-sat");
    expect(view.featuredKind).toBe("next_game");
    expect(view.gridGames.map((g) => g.id)).toEqual(["w18-sun"]);
  });
});

describe("FeaturedGameCard component", () => {
  beforeEach(async () => {
    localStorage.clear();
    usePreferencesStore.setState({
      favoriteTeam: null,
      region: "BR",
      spoilerFree: false,
      revealedGameIds: [],
      includeEnglishNews: true,
      picks: {},
    });
    await i18n.changeLanguage("pt-BR");
  });

  afterEach(() => {
    cleanup();
  });

  it("renders TNF badge, team names, broadcasts, and hides record when spoilerFree is active", () => {
    usePreferencesStore.setState({ spoilerFree: true, revealedGameIds: [] });

    const game = makeGame({
      id: "tnf-1",
      week: 13,
      date_utc: "2026-12-04T01:15:00Z",
      status_state: "pre",
      away: {
        team_abbr: "DAL",
        team_name: "Dallas Cowboys",
        short_name: "Cowboys",
        logo_url: "https://example.com/dal.png",
        home_away: "away",
        score: null,
        record: "6-6",
        winner: false,
        primary_color: "#003594",
      },
      home: {
        team_abbr: "DET",
        team_name: "Detroit Lions",
        short_name: "Lions",
        logo_url: "https://example.com/det.png",
        home_away: "home",
        score: null,
        record: "9-3",
        winner: false,
        primary_color: "#0076B6",
      },
    });

    render(
      <MemoryRouter>
        <I18nextProvider i18n={i18n}>
          <FeaturedGameCard game={game} kind="tnf" />
        </I18nextProvider>
      </MemoryRouter>
    );

    expect(screen.getByText("Thursday Night Football")).toBeInTheDocument();
    expect(screen.getByText("Em Destaque")).toBeInTheDocument();
    expect(screen.getByText("Dallas Cowboys")).toBeInTheDocument();
    expect(screen.getByText("Detroit Lions")).toBeInTheDocument();
    expect(screen.getByText("NFL Game Pass (DAZN)")).toBeInTheDocument();
    expect(screen.queryByText(/6-6/)).not.toBeInTheDocument();
    expect(screen.queryByText(/9-3/)).not.toBeInTheDocument();
  });
});

describe("HomePage integration", () => {
  beforeEach(async () => {
    localStorage.clear();
    usePreferencesStore.setState({
      favoriteTeam: null,
      region: "BR",
      spoilerFree: false,
      revealedGameIds: [],
      includeEnglishNews: true,
      picks: {},
    });
    await i18n.changeLanguage("pt-BR");
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("on Tuesday after Week 12 finishes, loads Week 13, hides Week 12 past games, features TNF, and renders all remaining Week 13 games", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 1, 14, 49, 0)); // Tuesday Dec 1, 2026

    const week12Response = makeScoreboard({
      week: 12,
      games: [
        makeGame({
          id: "w12-old-1",
          week: 12,
          date_utc: new Date(2026, 10, 29, 15, 0, 0).toISOString(),
          status_state: "post",
          status_detail: "FIM",
          away: {
            team_abbr: "GB",
            team_name: "Green Bay Packers",
            short_name: "Packers",
            logo_url: "https://example.com/gb.png",
            home_away: "away",
            score: 13,
            record: "6-5",
            winner: false,
            primary_color: "#203731",
          },
          home: {
            team_abbr: "LAR",
            team_name: "Los Angeles Rams",
            short_name: "Rams",
            logo_url: "https://example.com/lar.png",
            home_away: "home",
            score: 26,
            record: "7-4",
            winner: true,
            primary_color: "#003594",
          },
        }),
      ],
    });

    const w13Tnf = makeGame({
      id: "w13-tnf",
      week: 13,
      date_utc: "2026-12-04T01:15:00Z", // Thu Dec 3 20:15 ET
      status_state: "pre",
      away: {
        team_abbr: "SEA",
        team_name: "Seattle Seahawks",
        short_name: "Seahawks",
        logo_url: "https://example.com/sea.png",
        home_away: "away",
        score: null,
        record: "7-5",
        winner: false,
        primary_color: "#002244",
      },
      home: {
        team_abbr: "DET",
        team_name: "Detroit Lions",
        short_name: "Lions",
        logo_url: "https://example.com/det.png",
        home_away: "home",
        score: null,
        record: "9-3",
        winner: false,
        primary_color: "#0076B6",
      },
    });

    const w13Others = Array.from({ length: 8 }, (_, idx) =>
      makeGame({
        id: `w13-other-${idx + 1}`,
        week: 13,
        date_utc: "2026-12-06T18:00:00Z",
        status_state: "pre",
        away: {
          team_abbr: `A${idx + 1}`,
          team_name: `Away Team ${idx + 1}`,
          short_name: `Away${idx + 1}`,
          logo_url: `https://example.com/a${idx + 1}.png`,
          home_away: "away",
          score: null,
          record: "5-7",
          winner: false,
          primary_color: "#111827",
        },
        home: {
          team_abbr: `H${idx + 1}`,
          team_name: `Home Team ${idx + 1}`,
          short_name: `Home${idx + 1}`,
          logo_url: `https://example.com/h${idx + 1}.png`,
          home_away: "home",
          score: null,
          record: "7-5",
          winner: false,
          primary_color: "#1f2937",
        },
      })
    );

    const week13Response = makeScoreboard({
      week: 13,
      games: [...w13Others, w13Tnf],
    });

    const fetchGamesSpy = vi.spyOn(api, "fetchGames").mockImplementation(async (params) => {
      if (params.week === 13) return week13Response;
      return week12Response;
    });
    vi.spyOn(api, "fetchTeams").mockResolvedValue({ teams: [] });
    vi.spyOn(api, "fetchNews").mockResolvedValue({ items: [] });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <I18nextProvider i18n={i18n}>
            <HomePage />
          </I18nextProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Jogos da Próxima Semana")).toBeInTheDocument();
    });

    expect(screen.getByText("Thursday Night Football")).toBeInTheDocument();
    expect(screen.getByText("Seattle Seahawks")).toBeInTheDocument();
    expect(screen.getByText("Detroit Lions")).toBeInTheDocument();
    expect(screen.getByText(/2026 • Semana 13 \(BR\)/)).toBeInTheDocument();

    // All 8 remaining Week 13 games render (no slice(0, 6))
    for (let i = 1; i <= 8; i += 1) {
      expect(screen.getByText(`A${i}`)).toBeInTheDocument();
      expect(screen.getByText(`H${i}`)).toBeInTheDocument();
    }

    // Week 12 past games must not appear
    expect(screen.queryByText("Packers")).not.toBeInTheDocument();
    expect(screen.queryByText("Rams")).not.toBeInTheDocument();

    expect(fetchGamesSpy).toHaveBeenCalledWith(
      expect.objectContaining({ season: 2026, season_type: 2, week: 13 })
    );
  });
});
