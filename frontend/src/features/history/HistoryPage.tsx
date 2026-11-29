import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, History, Trophy } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  fetchHeadToHead,
  fetchHistorySeasons,
  fetchSuperBowls,
  fetchTeams,
} from "../../services/api";
import { usePreferencesStore } from "../../store/usePreferencesStore";
import { formatCalendarDate } from "../../utils/formatDate";

export function HistoryPage() {
  const { t, i18n } = useTranslation();
  const favoriteTeam = usePreferencesStore((s) => s.favoriteTeam);

  const [tab, setTab] = useState<"seasons" | "h2h">("seasons");
  const [selectedSeason, setSelectedSeason] = useState<number>(2025);
  const [teamA, setTeamA] = useState<string>(favoriteTeam || "KC");
  const [teamB, setTeamB] = useState<string>(favoriteTeam === "SF" ? "KC" : "SF");
  const [years, setYears] = useState<number>(10);

  const { data: teamsData } = useQuery({
    queryKey: ["teams"],
    queryFn: fetchTeams,
    staleTime: 1000 * 60 * 30,
  });

  const { data: superBowls, isLoading: sbLoading } = useQuery({
    queryKey: ["history", "superbowls"],
    queryFn: () => fetchSuperBowls(12),
  });

  const { data: seasonsData, isLoading: seasonsLoading } = useQuery({
    queryKey: ["history", "seasons"],
    queryFn: () => fetchHistorySeasons(2006, new Date().getFullYear()),
    enabled: tab === "seasons",
  });

  const { data: h2hData, isLoading: h2hLoading } = useQuery({
    queryKey: ["history", "h2h", teamA, teamB, years],
    queryFn: () => fetchHeadToHead(teamA, teamB, years),
    enabled: tab === "h2h" && teamA !== teamB,
  });

  const activeSeasonSummary =
    seasonsData?.seasons.find((s) => s.season === selectedSeason) ?? seasonsData?.seasons[0];

  const totalH2H = h2hData?.total_games || 0;
  const pctA = totalH2H > 0 ? Math.round(((h2hData?.team_a_wins ?? 0) / totalH2H) * 100) : 50;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{t("history.title")}</h1>
          <p className="mt-1 text-sm text-slate-400">{t("history.subtitle")}</p>
        </div>

        <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setTab("seasons")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition ${
              tab === "seasons" ? "bg-[var(--team-primary)] text-[var(--team-contrast)]" : "text-slate-400"
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            {t("history.tabSeasons")}
          </button>
          <button
            type="button"
            onClick={() => setTab("h2h")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition ${
              tab === "h2h" ? "bg-[var(--team-primary)] text-[var(--team-contrast)]" : "text-slate-400"
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            {t("history.tabH2H")}
          </button>
        </div>
      </div>

      {tab === "seasons" ? (
        <div className="space-y-8">
          {/* Super Bowl Champions */}
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Trophy className="h-5 w-5 text-amber-400" />
              {t("history.superBowls")}
            </h2>

            {sbLoading ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-32 animate-pulse rounded-2xl bg-slate-900" />
                ))}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(superBowls ?? []).map((sb) => (
                  <div
                    key={sb.season}
                    className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
                  >
                    <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                      <span className="font-bold text-amber-300">
                        {t("games.season")} {sb.season}
                      </span>
                      <span>{formatCalendarDate(sb.gameday, i18n.language)}</span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={sb.champion_logo}
                          alt={sb.champion_name}
                          className="h-10 w-10 object-contain"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-extrabold text-white">
                            {sb.champion_name}
                          </div>
                          <div className="text-xs text-slate-400">
                            vs {sb.runner_up_abbr}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-base font-extrabold text-white tabular-nums">
                        {sb.champion_score} - {sb.runner_up_score}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Season Explorer */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                <History className="h-5 w-5 text-[var(--team-accent)]" />
                {t("history.seasonDetails")}
              </h2>

              <select
                value={activeSeasonSummary?.season ?? selectedSeason}
                onChange={(e) => setSelectedSeason(Number(e.target.value))}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
              >
                {(seasonsData?.seasons ?? []).map((s) => (
                  <option key={s.season} value={s.season}>
                    {t("games.season")} {s.season}
                  </option>
                ))}
              </select>
            </div>

            {seasonsLoading ? (
              <div className="h-56 animate-pulse rounded-2xl bg-slate-900" />
            ) : activeSeasonSummary ? (
              <div className="grid gap-6 lg:grid-cols-2">
                {/* Playoff Games */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                  <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-300">
                    {t("history.playoffBracket")} ({activeSeasonSummary.season})
                  </h3>
                  <div className="space-y-2">
                    {activeSeasonSummary.playoff_games.map((g) => (
                      <div
                        key={g.game_id}
                        className="flex items-center justify-between rounded-xl bg-slate-950/70 px-3 py-2.5 text-xs"
                      >
                        <span className="w-12 font-bold text-[var(--team-accent)]">
                          {g.game_type}
                        </span>
                        <span className="font-semibold text-white">
                          {g.away_team} @ {g.home_team}
                        </span>
                        <span className="font-bold text-slate-200 tabular-nums">
                          {g.away_score ?? "-"} - {g.home_score ?? "-"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Top Standings Summary */}
                <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                  <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-300">
                    {t("history.regularStandings")} ({activeSeasonSummary.season})
                  </h3>
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-1.5">{t("gameDetail.team")}</th>
                        <th className="py-1.5">Div</th>
                        <th className="py-1.5 text-center">W-L-T</th>
                        <th className="py-1.5 text-center">PF</th>
                        <th className="py-1.5 text-center">PA</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeSeasonSummary.standings.slice(0, 16).map((st) => (
                        <tr key={st.abbr} className="border-b border-slate-800/40">
                          <td className="py-2 font-bold text-white">
                            <span className="inline-flex items-center gap-2">
                              <img src={st.logo_url} alt={st.abbr} className="h-4 w-4 object-contain" />
                              {st.abbr}
                            </span>
                          </td>
                          <td className="py-2 text-slate-400">
                            {st.conference} {st.division}
                          </td>
                          <td className="py-2 text-center font-semibold text-slate-200">
                            {st.wins}-{st.losses}
                            {st.ties ? `-${st.ties}` : ""}
                          </td>
                          <td className="py-2 text-center text-slate-300">{st.points_for}</td>
                          <td className="py-2 text-center text-slate-300">{st.points_against}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          {/* H2H Controls */}
          <div className="grid gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-400">
                {t("history.teamA")}
              </label>
              <select
                value={teamA}
                onChange={(e) => setTeamA(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {(teamsData?.teams ?? []).map((tm) => (
                  <option key={tm.abbr} value={tm.abbr}>
                    {tm.name} ({tm.abbr})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-400">
                {t("history.teamB")}
              </label>
              <select
                value={teamB}
                onChange={(e) => setTeamB(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {(teamsData?.teams ?? []).map((tm) => (
                  <option key={tm.abbr} value={tm.abbr}>
                    {tm.name} ({tm.abbr})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-400">
                {t("history.period")}
              </label>
              <select
                value={years}
                onChange={(e) => setYears(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value={5}>5 {t("history.yearsLabel")}</option>
                <option value={10}>10 {t("history.yearsLabel")}</option>
                <option value={20}>20 {t("history.yearsLabel")}</option>
              </select>
            </div>
          </div>

          {teamA === teamB ? (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-center text-sm text-amber-200">
              {t("history.sameTeamError")}
            </div>
          ) : h2hLoading || !h2hData ? (
            <div className="h-56 animate-pulse rounded-2xl bg-slate-900" />
          ) : (
            <div className="space-y-6">
              {/* Summary Card */}
              <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6">
                <div className="grid items-center gap-4 sm:grid-cols-3">
                  <div className="flex items-center gap-3">
                    <img src={h2hData.team_a.logo_url} alt={h2hData.team_a.abbr} className="h-14 w-14 object-contain" />
                    <div>
                      <div className="text-lg font-extrabold text-white">{h2hData.team_a.name}</div>
                      <div className="text-xs text-slate-400">
                        {t("history.avgPts")}: {h2hData.team_a_avg_points}
                      </div>
                    </div>
                  </div>

                  <div className="text-center">
                    <div className="text-3xl font-black text-white tabular-nums">
                      {h2hData.team_a_wins} - {h2hData.team_b_wins}
                      {h2hData.ties ? ` - ${h2hData.ties}` : ""}
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      {h2hData.total_games} {t("history.gamesPlayed")} • {h2hData.playoff_games_count}{" "}
                      Playoffs
                    </div>
                    <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-slate-800">
                      <div
                        style={{
                          width: `${pctA}%`,
                          backgroundColor: h2hData.team_a.primary_color,
                        }}
                      />
                      <div
                        style={{
                          width: `${100 - pctA}%`,
                          backgroundColor: h2hData.team_b.primary_color,
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 text-right">
                    <div>
                      <div className="text-lg font-extrabold text-white">{h2hData.team_b.name}</div>
                      <div className="text-xs text-slate-400">
                        {t("history.avgPts")}: {h2hData.team_b_avg_points}
                      </div>
                    </div>
                    <img src={h2hData.team_b.logo_url} alt={h2hData.team_b.abbr} className="h-14 w-14 object-contain" />
                  </div>
                </div>
              </div>

              {/* Matchup List */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-300">
                  {t("history.recentMatchups")}
                </h3>
                {h2hData.games.length === 0 ? (
                  <p className="text-sm text-slate-400">{t("history.noMatchups")}</p>
                ) : (
                  <div className="space-y-2">
                    {h2hData.games.map((g) => (
                      <div
                        key={g.game_id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/70 px-4 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-[var(--team-accent)]">
                            {g.season} • {g.game_type === "REG" ? `W${g.week}` : g.game_type}
                          </span>
                          <span className="text-slate-400">
                            {formatCalendarDate(g.gameday, i18n.language)}
                          </span>
                        </div>
                        <div className="font-bold text-white">
                          {g.away_team} {g.away_score ?? "-"} @ {g.home_score ?? "-"} {g.home_team}
                        </div>
                        <span className="text-slate-500">{g.stadium}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
