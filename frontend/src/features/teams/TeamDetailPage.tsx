import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  CalendarPlus,
  ExternalLink,
  Newspaper,
  Search,
  Star,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { fetchNews, fetchTeamDetail, getTeamIcsUrl } from "../../services/api";
import { usePreferencesStore } from "../../store/usePreferencesStore";
import {
  formatGameDateTime,
  formatOrdinalRank,
  formatRelativeDate,
  formatStandingSummary,
  translateStatLabel,
} from "../../utils/formatDate";

type TabKey = "schedule" | "roster" | "injuries" | "stats" | "news";

export function TeamDetailPage() {
  const { abbr } = useParams<{ abbr: string }>();
  const { t, i18n } = useTranslation();

  const favoriteTeam = usePreferencesStore((s) => s.favoriteTeam);
  const setFavoriteTeam = usePreferencesStore((s) => s.setFavoriteTeam);
  const spoilerFree = usePreferencesStore((s) => s.spoilerFree);
  const revealedGameIds = usePreferencesStore((s) => s.revealedGameIds);
  const revealGame = usePreferencesStore((s) => s.revealGame);
  const includeEnglishNews = usePreferencesStore((s) => s.includeEnglishNews);

  const translateStatus = (raw?: string | null) => {
    if (!raw) return "";
    const key = raw.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    return t(`teamDetail.status_${key}`, { defaultValue: raw });
  };

  const formatExperience = (years: number | null) => {
    if (years === null) return "";
    if (years === 0) return t("teamDetail.rookie");
    if (years === 1) return t("teamDetail.expOne");
    return `${years} ${t("teamDetail.expYears")}`;
  };

  const [activeTab, setActiveTab] = useState<TabKey>("schedule");
  const [unitFilter, setUnitFilter] = useState<"all" | "offense" | "defense" | "special_teams">("all");
  const [playerQuery, setPlayerQuery] = useState("");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["teamDetail", abbr],
    queryFn: () => fetchTeamDetail(abbr!),
    enabled: Boolean(abbr),
  });

  const { data: teamNews } = useQuery({
    queryKey: ["news", "teamDetail", abbr, i18n.language, includeEnglishNews],
    queryFn: () =>
      fetchNews({
        lang: i18n.language,
        team: abbr,
        limit: 12,
        include_en: includeEnglishNews,
      }),
    enabled: Boolean(abbr) && activeTab === "news",
  });

  const filteredRoster = useMemo(() => {
    const list = data?.roster ?? [];
    const q = playerQuery.trim().toLowerCase();
    return list.filter((p) => {
      if (unitFilter !== "all" && p.unit !== unitFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.position.toLowerCase().includes(q) ||
        (p.jersey && p.jersey.includes(q))
      );
    });
  }, [data?.roster, unitFilter, playerQuery]);

  if (isLoading) {
    return <div className="h-72 animate-pulse rounded-3xl bg-slate-900" />;
  }

  if (isError || !data) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
        <p className="text-sm text-rose-200">{t("common.error")}</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-3 rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white"
        >
          {t("common.retry")}
        </button>
      </div>
    );
  }

  const { team, standing_summary, schedule, roster, injuries, stats } = data;
  const isFav = favoriteTeam === team.abbr;

  const tabs: { key: TabKey; label: string; count?: number }[] = [
    { key: "schedule", label: t("teamDetail.tabSchedule"), count: schedule.length },
    { key: "roster", label: t("teamDetail.tabRoster"), count: roster.length },
    { key: "injuries", label: t("teamDetail.tabInjuries"), count: injuries.length },
    { key: "stats", label: t("teamDetail.tabStats"), count: stats.length },
    { key: "news", label: t("teamDetail.tabNews") },
  ];

  return (
    <div className="space-y-6">
      <Link
        to="/teams"
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-400 transition hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        {t("teamDetail.back")}
      </Link>

      {/* Team Hero */}
      <section
        className="rounded-3xl border border-slate-800 p-6 shadow-xl"
        style={{
          background: `linear-gradient(135deg, ${team.primary_color}35 0%, rgba(15, 23, 42, 0.96) 65%)`,
        }}
      >
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <img src={team.logo_url} alt={team.name} className="h-20 w-20 object-contain" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                {team.conference} {team.division} {!spoilerFree && team.record ? `• ${team.record}` : ""}
              </div>
              <h1 className="mt-0.5 text-2xl font-extrabold text-white sm:text-3xl">
                {team.name}
              </h1>
              <p className="mt-1 text-sm text-slate-300">
                {team.stadium}
                {!spoilerFree && standing_summary
                  ? ` • ${formatStandingSummary(standing_summary, i18n.language)}`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href={getTeamIcsUrl(team.abbr, i18n.language)}
              download
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-[var(--team-accent)]"
            >
              <CalendarPlus className="h-4 w-4 text-[var(--team-accent)]" />
              {t("teamDetail.exportIcs")}
            </a>

            <button
              type="button"
              onClick={() => setFavoriteTeam(isFav ? null : team.abbr)}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                isFav
                  ? "border-amber-400/60 bg-amber-400/20 text-amber-300"
                  : "border-slate-700 bg-slate-900/90 text-white hover:border-slate-500"
              }`}
            >
              <Star className={`h-4 w-4 ${isFav ? "fill-current" : ""}`} />
              {isFav ? t("teams.favorite") : t("teams.setFavorite")}
            </button>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === tab.key
                ? "bg-[var(--team-primary)] text-[var(--team-contrast)]"
                : "bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className="rounded-md bg-black/25 px-1.5 py-0.5 text-[10px]">
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === "schedule" && (
        <div className="space-y-2.5">
          {schedule.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
              {t("teamDetail.noSchedule")}
            </div>
          ) : (
            schedule.map((item) => (
              <Link
                key={item.game_id}
                to={`/games/${item.game_id}`}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 transition hover:border-slate-600"
              >
                <div className="flex items-center gap-3">
                  <span className="w-16 text-xs font-bold text-slate-400">
                    {t("games.week")} {item.week}
                  </span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-300">
                    {item.is_home ? t("teamDetail.home") : t("teamDetail.away")}
                  </span>
                  <img
                    src={item.opponent_logo}
                    alt={item.opponent_name}
                    className="h-8 w-8 object-contain"
                  />
                  <div>
                    <div className="text-sm font-bold text-white">{item.opponent_name}</div>
                    <div className="text-xs text-slate-400">
                      {formatGameDateTime(item.date_utc, i18n.language)}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  {(() => {
                    const isRevealed = !spoilerFree || revealedGameIds.includes(item.game_id);
                    if (item.status_state === "post" && isRevealed) {
                      return (
                        <span
                          className={`inline-flex items-center gap-2 rounded-lg px-3 py-1 text-xs font-bold tabular-nums ${
                            item.result === "W"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : item.result === "L"
                                ? "bg-rose-500/15 text-rose-300"
                                : "bg-slate-800 text-slate-200"
                          }`}
                        >
                          {item.result} {item.team_score} - {item.opponent_score}
                        </span>
                      );
                    }
                    if (item.status_state === "post") {
                      return (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            revealGame(item.game_id);
                          }}
                          className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25"
                        >
                          {t("games.revealScore")}
                        </button>
                      );
                    }
                    return (
                      <span className="text-xs font-medium text-slate-400">
                        {item.status_state === "pre"
                          ? formatGameDateTime(item.date_utc, i18n.language)
                          : item.status_detail}
                      </span>
                    );
                  })()}
                </div>
              </Link>
            ))
          )}
        </div>
      )}

      {activeTab === "roster" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs font-semibold">
              {(
                [
                  ["all", t("teamDetail.allUnits")],
                  ["offense", t("teamDetail.offense")],
                  ["defense", t("teamDetail.defense")],
                  ["special_teams", t("teamDetail.specialTeams")],
                ] as const
              ).map(([uKey, uLabel]) => (
                <button
                  key={uKey}
                  type="button"
                  onClick={() => setUnitFilter(uKey)}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    unitFilter === uKey ? "bg-slate-800 text-white" : "text-slate-400"
                  }`}
                >
                  {uLabel}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={playerQuery}
                onChange={(e) => setPlayerQuery(e.target.value)}
                placeholder={t("teamDetail.searchPlayer")}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2 pr-3 pl-9 text-xs text-white placeholder-slate-500 focus:border-[var(--team-accent)] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredRoster.map((player) => (
              <div
                key={player.id}
                className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-3.5"
              >
                {player.headshot_url ? (
                  <img
                    src={player.headshot_url}
                    alt={player.name}
                    className="h-12 w-12 rounded-full bg-slate-800 object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-800 text-slate-400">
                    <Users className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {player.jersey && (
                      <span className="text-xs font-extrabold text-[var(--team-accent)]">
                        #{player.jersey}
                      </span>
                    )}
                    <span className="truncate text-sm font-bold text-white">{player.name}</span>
                  </div>
                  <div className="text-xs text-slate-400">
                    {player.position}
                    {player.height ? ` • ${player.height}` : ""}
                    {player.weight ? ` • ${player.weight}` : ""}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {formatExperience(player.experience)}
                    {player.status ? ` • ${translateStatus(player.status)}` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "injuries" && (
        <div className="space-y-3">
          {injuries.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
              {t("teamDetail.noInjuries")}
            </div>
          ) : (
            injuries.map((inj, idx) => (
              <div
                key={`${inj.player_name}-${idx}`}
                className="flex flex-col justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 sm:flex-row sm:items-center"
              >
                <div className="flex items-center gap-3">
                  <Activity className="h-5 w-5 shrink-0 text-amber-400" />
                  <div>
                    <div className="text-sm font-bold text-white">
                      {inj.player_name} ({inj.position})
                    </div>
                    {inj.short_comment && (
                      <p className="text-xs text-slate-400">{inj.short_comment}</p>
                    )}
                  </div>
                </div>
                <span className="self-start rounded-lg bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-300 sm:self-center">
                  {translateStatus(inj.status)}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === "stats" && (
        <div>
          {stats.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
              {t("teamDetail.noStats")}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {stats.map((st) => (
                <div
                  key={st.key}
                  className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
                >
                  <div className="text-xs font-semibold text-slate-400">
                    {translateStatLabel(st.key, st.label, i18n.language)}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="text-2xl font-extrabold text-white tabular-nums">
                      {st.value}
                    </span>
                    {st.rank && (
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-bold text-[var(--team-accent)]">
                        {formatOrdinalRank(st.rank, i18n.language)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "news" && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {teamNews?.items.length ? (
            teamNews.items.map((item) => (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 transition hover:border-slate-600"
              >
                {item.image_url ? (
                  <img
                    src={item.image_url}
                    alt={item.title}
                    className="h-40 w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-40 items-center justify-center bg-slate-800/70">
                    <Newspaper className="h-8 w-8 text-slate-600" />
                  </div>
                )}
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300 uppercase">
                        {item.language}
                      </span>
                      <span className="text-slate-400">{item.source}</span>
                      <span className="text-slate-500">
                        {formatRelativeDate(item.published_at, i18n.language)}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-white group-hover:text-[var(--team-accent)]">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 line-clamp-2 text-xs text-slate-400">{item.description}</p>
                  </div>
                  <div className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--team-accent)]">
                    {t("news.readMore")}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </div>
                </div>
              </a>
            ))
          ) : (
            <div className="col-span-full rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
              {t("news.empty")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
