import { useQuery } from "@tanstack/react-query";
import { Award, Shield } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { fetchPlayoffPicture, fetchStandings } from "../../services/api";
import { usePreferencesStore } from "../../store/usePreferencesStore";
import type { ConferencePlayoffPicture } from "../../types/nfl";
import { formatNflPct } from "../../utils/formatDate";

function ConferenceBracket({
  picture,
  favoriteTeam,
}: {
  picture: ConferencePlayoffPicture;
  favoriteTeam: string | null;
}) {
  const { t } = useTranslation();

  return (
    <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-extrabold text-white">{picture.conference}</h2>
        <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-300">
          {t("playoffs.top7")}
        </span>
      </div>

      {/* Seeds 1-7 */}
      <div className="space-y-2">
        {picture.seeds.map((entry) => {
          const isFav = favoriteTeam === entry.abbr;
          return (
            <Link
              key={entry.abbr}
              to={`/teams/${entry.abbr}`}
              className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition hover:border-slate-600 ${
                isFav
                  ? "border-[var(--team-accent)] bg-[var(--team-surface-tint)]"
                  : "border-slate-800 bg-slate-950/60"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${
                    entry.seed === 1
                      ? "bg-amber-400/20 text-amber-300"
                      : entry.seed <= 4
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-sky-500/20 text-sky-300"
                  }`}
                >
                  #{entry.seed}
                </span>
                <img src={entry.logo_url} alt={entry.name} className="h-7 w-7 object-contain" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">{entry.name}</div>
                  <div className="text-[11px] text-slate-400">
                    {entry.is_division_leader
                      ? `${picture.conference} ${entry.division} • ${t("playoffs.divLeader")}`
                      : t("playoffs.wildCard")}
                    {entry.seed === 1 ? ` • ${t("playoffs.bye")}` : ""}
                  </div>
                </div>
              </div>
              <div className="text-right text-xs font-bold tabular-nums text-white">
                {entry.wins}-{entry.losses}
                {entry.ties ? `-${entry.ties}` : ""}
                <div className="text-[11px] font-normal text-slate-400">
                  {entry.point_diff >= 0 ? `+${entry.point_diff}` : entry.point_diff}
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Projected Wild Card Matchups */}
      {picture.wildcard_matchups.length > 0 && (
        <div className="space-y-2 border-t border-slate-800 pt-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            {t("playoffs.projectedWildCard")}
          </h3>
          <div className="grid gap-2">
            {picture.wildcard_matchups.map((m) => (
              <div
                key={`${m.high_seed.abbr}-${m.low_seed.abbr}`}
                className="flex items-center justify-between rounded-xl bg-slate-950/70 px-3 py-2 text-xs font-semibold"
              >
                <span className="text-slate-200">
                  #{m.low_seed.seed} {m.low_seed.abbr}
                </span>
                <span className="text-slate-500">@</span>
                <span className="text-white">
                  #{m.high_seed.seed} {m.high_seed.abbr}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* In the Hunt */}
      {picture.in_the_hunt.length > 0 && (
        <div className="space-y-2 border-t border-slate-800 pt-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            {t("playoffs.inTheHunt")}
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {picture.in_the_hunt.map((entry) => (
              <Link
                key={entry.abbr}
                to={`/teams/${entry.abbr}`}
                className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-950/50 px-3 py-2 text-xs hover:border-slate-600"
              >
                <span className="flex items-center gap-2 font-bold text-slate-200">
                  <img src={entry.logo_url} alt={entry.abbr} className="h-5 w-5 object-contain" />
                  #{entry.seed} {entry.abbr}
                </span>
                <span className="tabular-nums text-slate-400">
                  {entry.wins}-{entry.losses}
                  {entry.ties ? `-${entry.ties}` : ""}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function PlayoffsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<"picture" | "standings">("picture");
  const favoriteTeam = usePreferencesStore((s) => s.favoriteTeam);

  const { data: playoffData, isLoading: ppLoading } = useQuery({
    queryKey: ["playoffPicture"],
    queryFn: () => fetchPlayoffPicture(),
  });

  const { data: standingsData, isLoading: stLoading } = useQuery({
    queryKey: ["standings"],
    queryFn: () => fetchStandings(),
    enabled: tab === "standings",
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{t("playoffs.title")}</h1>
          <p className="mt-1 text-sm text-slate-400">{t("playoffs.subtitle")}</p>
        </div>

        <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setTab("picture")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition ${
              tab === "picture" ? "bg-[var(--team-primary)] text-[var(--team-contrast)]" : "text-slate-400"
            }`}
          >
            <Award className="h-3.5 w-3.5" />
            {t("playoffs.tabPicture")}
          </button>
          <button
            type="button"
            onClick={() => setTab("standings")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition ${
              tab === "standings" ? "bg-[var(--team-primary)] text-[var(--team-contrast)]" : "text-slate-400"
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            {t("playoffs.tabStandings")}
          </button>
        </div>
      </div>

      {tab === "picture" ? (
        ppLoading || !playoffData ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="h-96 animate-pulse rounded-2xl bg-slate-900" />
            <div className="h-96 animate-pulse rounded-2xl bg-slate-900" />
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <ConferenceBracket picture={playoffData.afc} favoriteTeam={favoriteTeam} />
            <ConferenceBracket picture={playoffData.nfc} favoriteTeam={favoriteTeam} />
          </div>
        )
      ) : stLoading || !standingsData ? (
        <div className="grid gap-6 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-60 animate-pulse rounded-2xl bg-slate-900" />
          ))}
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {standingsData.divisions.map((div) => (
            <section
              key={`${div.conference}-${div.division}`}
              className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
            >
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-300">
                {div.conference} {div.division}
              </h2>
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-2">{t("gameDetail.team")}</th>
                    <th className="px-2 py-2 text-center">W</th>
                    <th className="px-2 py-2 text-center">L</th>
                    <th className="px-2 py-2 text-center">T</th>
                    <th className="px-2 py-2 text-center">PCT</th>
                    <th className="px-2 py-2 text-center">PF</th>
                    <th className="px-2 py-2 text-center">PA</th>
                    <th className="pl-2 py-2 text-center">DIFF</th>
                  </tr>
                </thead>
                <tbody>
                  {div.teams.map((tm) => (
                    <tr
                      key={tm.abbr}
                      className={`border-b border-slate-800/50 ${
                        favoriteTeam === tm.abbr ? "bg-[var(--team-surface-tint)]" : ""
                      }`}
                    >
                      <td className="py-2.5 pr-2">
                        <Link
                          to={`/teams/${tm.abbr}`}
                          className="flex items-center gap-2 font-bold text-white hover:text-[var(--team-accent)]"
                        >
                          <img src={tm.logo_url} alt={tm.abbr} className="h-5 w-5 object-contain" />
                          <span>{tm.abbr}</span>
                        </Link>
                      </td>
                      <td className="px-2 py-2.5 text-center font-semibold text-white">{tm.wins}</td>
                      <td className="px-2 py-2.5 text-center text-slate-300">{tm.losses}</td>
                      <td className="px-2 py-2.5 text-center text-slate-400">{tm.ties}</td>
                      <td className="px-2 py-2.5 text-center text-slate-300">{formatNflPct(tm.win_pct)}</td>
                      <td className="px-2 py-2.5 text-center text-slate-300">{tm.points_for}</td>
                      <td className="px-2 py-2.5 text-center text-slate-300">{tm.points_against}</td>
                      <td className="pl-2 py-2.5 text-center font-semibold text-slate-200">
                        {tm.point_diff >= 0 ? `+${tm.point_diff}` : tm.point_diff}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
