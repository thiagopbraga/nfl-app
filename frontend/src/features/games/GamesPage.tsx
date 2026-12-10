import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { GameCard } from "../../components/GameCard";
import { WeekSelect } from "../../components/WeekSelect";
import { fetchGames } from "../../services/api";
import { usePreferencesStore } from "../../store/usePreferencesStore";
import type { GameCard as GameCardType, ScoreboardResponse } from "../../types/nfl";
import { formatDayGroupHeader, formatWeekLabel, getLocalDayKey } from "../../utils/formatDate";

const CURRENT_YEAR = new Date().getFullYear();
const SEASONS = Array.from({ length: 8 }, (_, idx) => CURRENT_YEAR - idx);

export function GamesPage() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const region = usePreferencesStore((s) => s.region);

  const [season, setSeason] = useState<number | undefined>(undefined);
  const [seasonType, setSeasonType] = useState<number | undefined>(undefined);
  const [week, setWeek] = useState<number | undefined>(undefined);
  const [teamQuery, setTeamQuery] = useState("");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["games", season, seasonType, week, region, i18n.language],
    queryFn: () =>
      fetchGames({
        season,
        season_type: seasonType,
        week,
        region,
        lang: i18n.language,
      }),
    // A home já carregou a semana atual. Reusar esse cache evita o flash de "Semana 1".
    placeholderData: () => {
      if (season !== undefined || seasonType !== undefined || week !== undefined) return undefined;
      return queryClient.getQueryData<ScoreboardResponse>([
        "games",
        "current",
        region,
        i18n.language,
      ]);
    },
    refetchInterval: (query) => {
      const hasLive = query.state.data?.games.some((g) => g.status_state === "in");
      return hasLive ? 45_000 : false;
    },
  });

  // Scoreboard sem filtros = semana em andamento segundo a ESPN. Mesma chave da
  // carga inicial da página, então não gera requisição extra.
  const { data: currentData } = useQuery({
    queryKey: ["games", undefined, undefined, undefined, region, i18n.language],
    queryFn: () => fetchGames({ region, lang: i18n.language }),
    staleTime: 5 * 60_000,
  });

  const filteredGames = useMemo(() => {
    const games = [...(data?.games ?? [])].sort(
      (a, b) => new Date(a.date_utc).getTime() - new Date(b.date_utc).getTime()
    );
    const q = teamQuery.trim().toLowerCase();
    if (!q) return games;
    return games.filter(
      (g) =>
        g.home.team_name.toLowerCase().includes(q) ||
        g.away.team_name.toLowerCase().includes(q) ||
        g.home.team_abbr.toLowerCase().includes(q) ||
        g.away.team_abbr.toLowerCase().includes(q)
    );
  }, [data?.games, teamQuery]);

  const groupedByDay = useMemo(() => {
    const map = new Map<string, { label: string; games: GameCardType[] }>();
    for (const game of filteredGames) {
      const key = getLocalDayKey(game.date_utc);
      if (!map.has(key)) {
        map.set(key, {
          label: formatDayGroupHeader(game.date_utc, i18n.language),
          games: [],
        });
      }
      map.get(key)!.games.push(game);
    }
    return Array.from(map.entries());
  }, [filteredGames, i18n.language]);

  const hasLiveGames = filteredGames.some((g) => g.status_state === "in");
  const activeSeason = season ?? data?.season ?? CURRENT_YEAR;
  const activeType = seasonType ?? data?.season_type ?? 2;
  const activeWeek = week ?? data?.week;
  const currentWeek =
    currentData &&
    currentData.season === activeSeason &&
    currentData.season_type === activeType
      ? currentData.week
      : undefined;
  const weekOptions = (
    data?.available_weeks.length
      ? data.available_weeks
      : Array.from({ length: 18 }, (_, i) => ({
          week: i + 1,
          label: `${t("games.week")} ${i + 1}`,
        }))
  ).map((w) => ({ value: w.week, label: formatWeekLabel(w.label, i18n.language) }));

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{t("games.title")}</h1>
          <p className="mt-1 text-sm text-slate-400">{t("games.subtitle")}</p>
        </div>

        {hasLiveGames && (
          <div className="inline-flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            {t("games.autoRefreshNote")}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-400">
            {t("games.season")}
          </label>
          <select
            value={activeSeason}
            onChange={(e) => {
              setSeason(Number(e.target.value));
              setWeek(1);
            }}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-[var(--team-accent)] focus:outline-none"
          >
            {SEASONS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-400">
            {t("games.seasonType")}
          </label>
          <select
            value={activeType}
            onChange={(e) => {
              setSeasonType(Number(e.target.value));
              setWeek(1);
            }}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-[var(--team-accent)] focus:outline-none"
          >
            <option value={1}>{t("games.preseason")}</option>
            <option value={2}>{t("games.regular")}</option>
            <option value={3}>{t("games.postseason")}</option>
          </select>
        </div>

        <div>
          <label id="games-week-label" className="mb-1 block text-xs font-semibold text-slate-400">
            {t("games.week")}
          </label>
          {activeWeek === undefined ? (
            <div
              role="status"
              aria-label={t("common.loading")}
              className="flex h-10 items-center rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-400"
            >
              <span className="truncate">{t("common.loading")}</span>
            </div>
          ) : (
            <WeekSelect
              ariaLabelledBy="games-week-label"
              value={activeWeek}
              options={weekOptions}
              onChange={setWeek}
              currentValue={currentWeek}
              currentLabel={t("games.currentWeek")}
            />
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-400">
            {t("nav.teams")}
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={teamQuery}
              onChange={(e) => setTeamQuery(e.target.value)}
              placeholder={t("games.searchTeam")}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pr-3 pl-9 text-sm text-white placeholder-slate-500 focus:border-[var(--team-accent)] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-slate-900" />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
          <p className="text-sm text-rose-200">{t("common.error")}</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-3 rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
          >
            {t("common.retry")}
          </button>
        </div>
      ) : groupedByDay.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
          {t("games.noGames")}
        </div>
      ) : (
        <div className="space-y-8">
          {groupedByDay.map(([dayKey, group]) => (
            <div key={dayKey} className="space-y-3">
              <h2 className="border-b border-slate-800 pb-2 text-sm font-bold uppercase tracking-wider text-slate-300">
                {group.label}
              </h2>
              <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {group.games.map((game) => (
                  <GameCard key={game.id} game={game} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
