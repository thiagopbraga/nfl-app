import type { GameCard, ScoreboardResponse } from "../types/nfl";
import { getLocalDayKey } from "./formatDate";

export interface NextWeekTarget {
  season: number;
  season_type: number;
  week: number;
}

export type HomeFeaturedKind = "tnf" | "next_game";

export interface HomeGamesViewModel {
  activeScoreboard: ScoreboardResponse | undefined;
  isNextWeekPreview: boolean;
  featuredGame: GameCard | null;
  featuredKind: HomeFeaturedKind | null;
  gridGames: GameCard[];
  todayCarryoverGames: GameCard[];
  hiddenPastGamesCount: number;
}

export function getLocalDayKeyFromDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isGameVisibleOnHome(game: GameCard, now: Date = new Date()): boolean {
  if (game.status_state === "in") {
    return true;
  }

  const gameDay = getLocalDayKey(game.date_utc);
  if (gameDay === "unknown") {
    return game.status_state !== "post";
  }

  return gameDay >= getLocalDayKeyFromDate(now);
}

export function isWeekFinished(games: GameCard[]): boolean {
  return games.length > 0 && games.every((g) => g.status_state === "post");
}

export function getNextWeekTarget(scoreboard: ScoreboardResponse): NextWeekTarget | null {
  const sortedWeeks = [...scoreboard.available_weeks].sort((a, b) => a.week - b.week);
  const nextAvailable = sortedWeeks.find((w) => w.week > scoreboard.week);
  if (nextAvailable) {
    return {
      season: scoreboard.season,
      season_type: scoreboard.season_type,
      week: nextAvailable.week,
    };
  }

  if (scoreboard.season_type === 1) {
    return {
      season: scoreboard.season,
      season_type: 2,
      week: 1,
    };
  }

  if (scoreboard.season_type === 2) {
    if (scoreboard.available_weeks.length === 0 && scoreboard.week < 18) {
      return {
        season: scoreboard.season,
        season_type: 2,
        week: scoreboard.week + 1,
      };
    }
    return {
      season: scoreboard.season,
      season_type: 3,
      week: 1,
    };
  }

  return null;
}

export function shouldLoadNextWeek(
  scoreboard: ScoreboardResponse | undefined,
  now: Date = new Date()
): boolean {
  if (!scoreboard || !isWeekFinished(scoreboard.games)) {
    return false;
  }
  const isTuesday = now.getDay() === 2;
  const visibleCurrent = scoreboard.games.filter((g) => isGameVisibleOnHome(g, now));
  return isTuesday || visibleCurrent.length === 0;
}

function getEasternWeekdayAndHour(dateUtc: string): { weekday: string; hour: number } | null {
  if (!dateUtc) return null;
  const date = new Date(dateUtc);
  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "numeric",
    hour12: false,
  }).formatToParts(date);

  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "";
  const hourStr = parts.find((p) => p.type === "hour")?.value ?? "";
  const hourNum = Number.parseInt(hourStr, 10);
  if (!weekday || Number.isNaN(hourNum)) return null;

  return { weekday, hour: hourNum % 24 };
}

export function isThursdayGame(game: GameCard): boolean {
  const et = getEasternWeekdayAndHour(game.date_utc);
  return et?.weekday === "Thu";
}

export function isThursdayNightFootball(game: GameCard): boolean {
  const et = getEasternWeekdayAndHour(game.date_utc);
  return et !== null && et.weekday === "Thu" && et.hour >= 19;
}

const STATUS_PRIORITY: Record<string, number> = {
  in: 0,
  pre: 1,
  post: 2,
};

export function sortHomeGames(games: GameCard[]): GameCard[] {
  return [...games].sort((a, b) => {
    const pa = STATUS_PRIORITY[a.status_state] ?? 1;
    const pb = STATUS_PRIORITY[b.status_state] ?? 1;
    if (pa !== pb) return pa - pb;
    const ta = new Date(a.date_utc).getTime();
    const tb = new Date(b.date_utc).getTime();
    if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
    if (Number.isNaN(ta)) return 1;
    if (Number.isNaN(tb)) return -1;
    return ta - tb;
  });
}

export function buildHomeGamesView(
  currentScoreboard: ScoreboardResponse | undefined,
  nextScoreboard: ScoreboardResponse | undefined,
  now: Date = new Date()
): HomeGamesViewModel {
  if (!currentScoreboard) {
    return {
      activeScoreboard: undefined,
      isNextWeekPreview: false,
      featuredGame: null,
      featuredKind: null,
      gridGames: [],
      todayCarryoverGames: [],
      hiddenPastGamesCount: 0,
    };
  }

  const rollover = shouldLoadNextWeek(currentScoreboard, now);
  const currentVisible = currentScoreboard.games.filter((g) => isGameVisibleOnHome(g, now));

  let activeScoreboard: ScoreboardResponse;
  let isNextWeekPreview: boolean;
  let todayCarryoverGames: GameCard[];
  let visibleActive: GameCard[];
  let hiddenPastGamesCount: number;

  if (rollover && nextScoreboard && nextScoreboard.games.length > 0) {
    activeScoreboard = nextScoreboard;
    isNextWeekPreview = true;
    todayCarryoverGames = sortHomeGames(currentVisible);
    visibleActive = nextScoreboard.games.filter((g) => isGameVisibleOnHome(g, now));
    hiddenPastGamesCount = nextScoreboard.games.length - visibleActive.length;
  } else {
    activeScoreboard = currentScoreboard;
    isNextWeekPreview = false;
    todayCarryoverGames = [];
    visibleActive = currentVisible;
    hiddenPastGamesCount = currentScoreboard.games.length - currentVisible.length;
  }

  const sortedVisible = sortHomeGames(visibleActive);

  let featuredGame: GameCard | null = null;
  let featuredKind: HomeFeaturedKind | null = null;

  const liveThursday = sortedVisible.find(
    (g) => g.status_state === "in" && isThursdayGame(g)
  );
  const tnfGame = sortedVisible.find((g) => isThursdayNightFootball(g));
  const anyThursday = sortedVisible.find((g) => isThursdayGame(g));

  if (liveThursday) {
    featuredGame = liveThursday;
    featuredKind = "tnf";
  } else if (tnfGame) {
    featuredGame = tnfGame;
    featuredKind = "tnf";
  } else if (anyThursday) {
    featuredGame = anyThursday;
    featuredKind = "tnf";
  } else if (
    (isNextWeekPreview || now.getDay() === 2 || now.getDay() === 3) &&
    sortedVisible.length > 0 &&
    sortedVisible.every((g) => g.status_state === "pre")
  ) {
    featuredGame = sortedVisible[0];
    featuredKind = "next_game";
  }

  const gridGames = featuredGame
    ? sortedVisible.filter((g) => g.id !== featuredGame.id)
    : sortedVisible;

  return {
    activeScoreboard,
    isNextWeekPreview,
    featuredGame,
    featuredKind,
    gridGames,
    todayCarryoverGames,
    hiddenPastGamesCount,
  };
}
