import { useQuery } from "@tanstack/react-query";
import { Search, Star } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { fetchTeams } from "../../services/api";
import { usePreferencesStore } from "../../store/usePreferencesStore";
import type { TeamMeta } from "../../types/nfl";

const DIVISION_ORDER = [
  ["AFC", "East"],
  ["AFC", "North"],
  ["AFC", "South"],
  ["AFC", "West"],
  ["NFC", "East"],
  ["NFC", "North"],
  ["NFC", "South"],
  ["NFC", "West"],
] as const;

export function TeamsPage() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const favoriteTeam = usePreferencesStore((s) => s.favoriteTeam);
  const setFavoriteTeam = usePreferencesStore((s) => s.setFavoriteTeam);

  const { data, isLoading } = useQuery({
    queryKey: ["teams"],
    queryFn: fetchTeams,
    staleTime: 1000 * 60 * 30,
  });

  const filteredByDivision = useMemo(() => {
    const teams = data?.teams ?? [];
    const q = query.trim().toLowerCase();

    return DIVISION_ORDER.map(([conf, div]) => {
      const items = teams.filter((team) => {
        if (team.conference !== conf || team.division !== div) return false;
        if (!q) return true;
        return (
          team.name.toLowerCase().includes(q) ||
          team.abbr.toLowerCase().includes(q) ||
          team.city.toLowerCase().includes(q)
        );
      });
      return { title: `${conf} ${div}`, teams: items };
    }).filter((group) => group.teams.length > 0);
  }, [data?.teams, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{t("teams.title")}</h1>
          <p className="mt-1 text-sm text-slate-400">{t("teams.subtitle")}</p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("teams.searchPlaceholder")}
            className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2 pr-3 pl-9 text-sm text-white placeholder-slate-500 focus:border-[var(--team-accent)] focus:outline-none"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-slate-900" />
          ))}
        </div>
      ) : (
        <div className="grid min-w-0 gap-6 md:grid-cols-2">
          {filteredByDivision.map((group) => (
            <section
              key={group.title}
              className="min-w-0 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
            >
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-300">
                {group.title}
              </h2>
              <div className="space-y-2">
                {group.teams.map((team: TeamMeta) => {
                  const isFav = favoriteTeam === team.abbr;
                  return (
                    <Link
                      key={team.abbr}
                      to={`/teams/${team.abbr}`}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition hover:border-slate-600 ${
                        isFav
                          ? "border-[var(--team-accent)] bg-[var(--team-surface-tint)]"
                          : "border-slate-800 bg-slate-950/60"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="h-9 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: team.primary_color }}
                        />
                        <img
                          src={team.logo_url}
                          alt={team.name}
                          className="h-10 w-10 shrink-0 object-contain"
                          loading="lazy"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-bold text-white">{team.name}</div>
                          <div className="truncate text-xs text-slate-400">
                            {team.abbr} {team.record ? `• ${team.record}` : ""} • {team.stadium}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setFavoriteTeam(isFav ? null : team.abbr);
                        }}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                          isFav
                            ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                            : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                        }`}
                      >
                        <Star className={`h-3.5 w-3.5 ${isFav ? "fill-current" : ""}`} />
                        <span>{isFav ? t("teams.favorite") : t("teams.setFavorite")}</span>
                      </button>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
