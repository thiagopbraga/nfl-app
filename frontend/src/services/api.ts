import type {
  GameDetailResponse,
  GlossaryResponse,
  HeadToHeadResponse,
  HistorySeasonsResponse,
  NewsResponse,
  PlayoffPictureResponse,
  PushVapidKeyResponse,
  RegionCode,
  ScoreboardResponse,
  StandingsResponse,
  SuperBowlEntry,
  TeamDetailResponse,
  TeamListResponse,
  TranslateNewsRequest,
  TranslateNewsResponse,
} from "../types/nfl";

const API_BASE = "/api/v1";

async function fetchJson<T>(path: string, params?: Record<string, string | number | boolean | undefined>): Promise<T> {
  const url = new URL(`${API_BASE}${path}`, window.location.origin);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }
  const response = await fetch(url.toString());
  if (!response.ok) {
    throw new Error(`API error (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export function fetchGames(params: {
  season?: number;
  season_type?: number;
  week?: number;
  region: RegionCode;
  lang: string;
  team?: string;
}): Promise<ScoreboardResponse> {
  return fetchJson<ScoreboardResponse>("/games", params);
}

export function fetchGameDetail(
  gameId: string,
  region: RegionCode,
  lang: string
): Promise<GameDetailResponse> {
  return fetchJson<GameDetailResponse>(`/games/${encodeURIComponent(gameId)}`, {
    region,
    lang,
  });
}

export function fetchTeams(): Promise<TeamListResponse> {
  return fetchJson<TeamListResponse>("/teams");
}

export function fetchTeamDetail(abbr: string, season?: number): Promise<TeamDetailResponse> {
  return fetchJson<TeamDetailResponse>(`/teams/${encodeURIComponent(abbr)}`, { season });
}

export function fetchNews(params: {
  lang: string;
  team?: string | null;
  limit?: number;
  include_en?: boolean;
}): Promise<NewsResponse> {
  return fetchJson<NewsResponse>("/news", {
    lang: params.lang,
    team: params.team ?? undefined,
    limit: params.limit ?? 20,
    include_en: params.include_en ?? true,
  });
}

export async function translateNews(
  payload: TranslateNewsRequest
): Promise<TranslateNewsResponse> {
  const response = await fetch(`${API_BASE}/news/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`API error (${response.status})`);
  }
  return response.json() as Promise<TranslateNewsResponse>;
}

export function getTeamIcsUrl(abbr: string, lang: string, season?: number): string {
  const params = new URLSearchParams({ lang });
  if (season) params.set("season", String(season));
  return `${API_BASE}/teams/${encodeURIComponent(abbr)}/schedule.ics?${params.toString()}`;
}

export function getGameIcsUrl(gameId: string, region: RegionCode, lang: string): string {
  const params = new URLSearchParams({ region, lang });
  return `${API_BASE}/games/${encodeURIComponent(gameId)}/calendar.ics?${params.toString()}`;
}

export function fetchStandings(season?: number): Promise<StandingsResponse> {
  return fetchJson<StandingsResponse>("/standings", { season });
}

export function fetchPlayoffPicture(season?: number): Promise<PlayoffPictureResponse> {
  return fetchJson<PlayoffPictureResponse>("/playoff-picture", { season });
}

export function fetchSuperBowls(limit = 15): Promise<SuperBowlEntry[]> {
  return fetchJson<SuperBowlEntry[]>("/history/superbowls", { limit });
}

export function fetchHistorySeasons(from_year = 2016, to_year = 2025): Promise<HistorySeasonsResponse> {
  return fetchJson<HistorySeasonsResponse>("/history/seasons", { from_year, to_year });
}

export function fetchHeadToHead(
  team_a: string,
  team_b: string,
  years = 10
): Promise<HeadToHeadResponse> {
  return fetchJson<HeadToHeadResponse>("/history/h2h", { team_a, team_b, years });
}

export function fetchGlossary(params: {
  lang: string;
  category?: string;
  q?: string;
}): Promise<GlossaryResponse> {
  return fetchJson<GlossaryResponse>("/glossary", params);
}

export function fetchVapidPublicKey(): Promise<PushVapidKeyResponse> {
  return fetchJson<PushVapidKeyResponse>("/push/vapid-public-key");
}

export async function subscribePush(payload: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  favorite_team: string | null;
  locale: string;
  notify_kickoff: boolean;
  notify_news: boolean;
  notify_final: boolean;
}): Promise<void> {
  const response = await fetch(`${API_BASE}/push/subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Push subscribe error (${response.status})`);
  }
}
