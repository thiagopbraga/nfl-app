import { useAuthStore } from "../store/useAuthStore";
import type {
  AuthTokenResponse,
  BrazilSpotlightResponse,
  BroadcastOverrideItem,
  BroadcastOverridesResponse,
  GameDetailResponse,
  GlossaryResponse,
  HeadToHeadResponse,
  HistorySeasonsResponse,
  LeagueLeaderboardResponse,
  LeagueSummary,
  NewsResponse,
  PickItem,
  PlayoffPictureResponse,
  PushStatusResponse,
  PushVapidKeyResponse,
  RegionCode,
  ScoreboardResponse,
  StandingsResponse,
  SuperBowlEntry,
  TeamDetailResponse,
  TeamListResponse,
  TranslateNewsRequest,
  TranslateNewsResponse,
  UserPicksResponse,
  UserProfile,
} from "../types/nfl";

const API_BASE = "/api/v1";

function authHeaders(): Record<string, string> {
  const token = useAuthStore.getState().token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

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

export function fetchPushStatus(): Promise<PushStatusResponse> {
  return fetchJson<PushStatusResponse>("/push/status");
}

export async function updatePushPreferences(payload: {
  endpoint: string;
  favorite_team?: string | null;
  locale?: string;
  notify_kickoff?: boolean;
  notify_news?: boolean;
  notify_final?: boolean;
}): Promise<void> {
  const response = await fetch(`${API_BASE}/push/preferences`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Push preferences error (${response.status})`);
  }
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

export async function registerUser(payload: {
  email: string;
  display_name: string;
  password: string;
  favorite_team: string | null;
  region: RegionCode;
  locale: string;
  spoiler_free: boolean;
}): Promise<AuthTokenResponse> {
  const response = await fetch(`${API_BASE}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.detail || `Auth error (${response.status})`);
  }
  return response.json() as Promise<AuthTokenResponse>;
}

export async function loginUser(payload: {
  email: string;
  password: string;
}): Promise<AuthTokenResponse> {
  const response = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.detail || `Login error (${response.status})`);
  }
  return response.json() as Promise<AuthTokenResponse>;
}

export async function fetchMe(): Promise<UserProfile> {
  const response = await fetch(`${API_BASE}/auth/me`, {
    headers: { ...authHeaders() },
  });
  if (!response.ok) throw new Error(`Auth error (${response.status})`);
  return response.json() as Promise<UserProfile>;
}

export async function updateUserPreferences(payload: {
  favorite_team?: string | null;
  region?: RegionCode;
  locale?: string;
  spoiler_free?: boolean;
}): Promise<UserProfile> {
  const response = await fetch(`${API_BASE}/auth/me/preferences`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`Preferences error (${response.status})`);
  return response.json() as Promise<UserProfile>;
}

export async function fetchCloudPicks(season?: number, week?: number): Promise<UserPicksResponse> {
  const url = new URL(`${API_BASE}/pickem/picks`, window.location.origin);
  if (season) url.searchParams.set("season", String(season));
  if (week) url.searchParams.set("week", String(week));
  const response = await fetch(url.toString(), { headers: { ...authHeaders() } });
  if (!response.ok) throw new Error(`Picks error (${response.status})`);
  return response.json() as Promise<UserPicksResponse>;
}

export async function saveCloudPicks(picks: PickItem[]): Promise<UserPicksResponse> {
  const response = await fetch(`${API_BASE}/pickem/picks`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ picks }),
  });
  if (!response.ok) throw new Error(`Save picks error (${response.status})`);
  return response.json() as Promise<UserPicksResponse>;
}

export async function fetchMyLeagues(): Promise<LeagueSummary[]> {
  const response = await fetch(`${API_BASE}/pickem/leagues`, {
    headers: { ...authHeaders() },
  });
  if (!response.ok) throw new Error(`Leagues error (${response.status})`);
  return response.json() as Promise<LeagueSummary[]>;
}

export async function createLeague(name: string): Promise<LeagueSummary> {
  const response = await fetch(`${API_BASE}/pickem/leagues`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ name }),
  });
  if (!response.ok) throw new Error(`Create league error (${response.status})`);
  return response.json() as Promise<LeagueSummary>;
}

export async function joinLeague(invite_code: string): Promise<LeagueSummary> {
  const response = await fetch(`${API_BASE}/pickem/leagues/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ invite_code }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.detail || `Join league error (${response.status})`);
  }
  return response.json() as Promise<LeagueSummary>;
}

export async function fetchLeagueLeaderboard(
  leagueId: number,
  season?: number,
  week?: number
): Promise<LeagueLeaderboardResponse> {
  const url = new URL(`${API_BASE}/pickem/leagues/${leagueId}/leaderboard`, window.location.origin);
  if (season) url.searchParams.set("season", String(season));
  if (week) url.searchParams.set("week", String(week));
  const response = await fetch(url.toString(), { headers: { ...authHeaders() } });
  if (!response.ok) throw new Error(`Leaderboard error (${response.status})`);
  return response.json() as Promise<LeagueLeaderboardResponse>;
}

export function fetchBrazilSpotlight(lang: string): Promise<BrazilSpotlightResponse> {
  return fetchJson<BrazilSpotlightResponse>("/brazil-spotlight", { lang });
}

export function fetchBroadcastOverrides(): Promise<BroadcastOverridesResponse> {
  return fetchJson<BroadcastOverridesResponse>("/broadcasts/overrides");
}

export async function saveBroadcastOverride(
  gameId: string,
  providers: string[],
  custom_note?: string
): Promise<BroadcastOverrideItem> {
  const response = await fetch(`${API_BASE}/broadcasts/overrides/${encodeURIComponent(gameId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ providers, custom_note: custom_note || null }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.detail || `Override error (${response.status})`);
  }
  return response.json() as Promise<BroadcastOverrideItem>;
}

export async function deleteBroadcastOverride(gameId: string): Promise<void> {
  const response = await fetch(`${API_BASE}/broadcasts/overrides/${encodeURIComponent(gameId)}`, {
    method: "DELETE",
    headers: { ...authHeaders() },
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.detail || `Delete override error (${response.status})`);
  }
}
