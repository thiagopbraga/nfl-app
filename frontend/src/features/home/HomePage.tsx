import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Newspaper, Sparkles, Star } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { GameCard } from "../../components/GameCard";
import { TeamSelectorModal } from "../../components/TeamSelectorModal";
import { fetchGames, fetchNews, fetchTeams } from "../../services/api";
import { usePreferencesStore } from "../../store/usePreferencesStore";
import { formatRelativeDate } from "../../utils/formatDate";

export function HomePage() {
  const { t, i18n } = useTranslation();
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [newsTab, setNewsTab] = useState<"all" | "team">("all");

  const favoriteTeam = usePreferencesStore((s) => s.favoriteTeam);
  const region = usePreferencesStore((s) => s.region);
  const spoilerFree = usePreferencesStore((s) => s.spoilerFree);
  const includeEnglishNews = usePreferencesStore((s) => s.includeEnglishNews);

  const { data: teamsData } = useQuery({
    queryKey: ["teams"],
    queryFn: fetchTeams,
    staleTime: 1000 * 60 * 30,
  });

  const { data: scoreboardData, isLoading: gamesLoading } = useQuery({
    queryKey: ["games", "current", region, i18n.language],
    queryFn: () => fetchGames({ region, lang: i18n.language }),
    refetchInterval: 45_000,
  });

  const effectiveTeamFilter = newsTab === "team" && favoriteTeam ? favoriteTeam : null;

  const { data: newsData, isLoading: newsLoading } = useQuery({
    queryKey: ["news", "home", i18n.language, effectiveTeamFilter, includeEnglishNews],
    queryFn: () =>
      fetchNews({
        lang: i18n.language,
        team: effectiveTeamFilter,
        limit: 6,
        include_en: includeEnglishNews,
      }),
  });

  const favTeamMeta = teamsData?.teams.find((team) => team.abbr === favoriteTeam) ?? null;
  const games = scoreboardData?.games ?? [];
  const favGame = favoriteTeam
    ? games.find((g) => g.home.team_abbr === favoriteTeam || g.away.team_abbr === favoriteTeam) ?? null
    : null;

  return (
    <div className="min-w-0 space-y-8">
      {/* My Team Hero Widget */}
      {favTeamMeta ? (
        <section
          className="relative overflow-hidden rounded-3xl border border-[var(--team-accent)]/50 p-6 shadow-xl"
          style={{
            background:
              "linear-gradient(135deg, var(--team-surface-tint) 0%, rgba(15, 23, 42, 0.96) 65%)",
          }}
        >
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="flex items-center gap-4">
              <img
                src={favTeamMeta.logo_url}
                alt={favTeamMeta.name}
                className="h-16 w-16 shrink-0 object-contain sm:h-20 sm:w-20"
              />
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--team-accent)]">
                  <Star className="h-3.5 w-3.5 fill-current" />
                  {t("home.myTeamHeader")}
                </div>
                <h1 className="mt-0.5 text-2xl font-extrabold text-white sm:text-3xl">
                  {favTeamMeta.name}
                </h1>
                <p className="mt-1 text-sm text-slate-300">
                  {favTeamMeta.conference} {favTeamMeta.division}
                  {!spoilerFree && favTeamMeta.record ? ` • ${favTeamMeta.record}` : ""} • {favTeamMeta.stadium}
                </p>
              </div>
            </div>

            <div className="min-w-0 w-full lg:max-w-md">
              {favGame ? (
                <div>
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                    {favGame.status_state === "in"
                      ? t("home.liveNow")
                      : favGame.status_state === "post"
                        ? t("home.lastResult")
                        : t("home.nextGame")}
                  </div>
                  <GameCard game={favGame} />
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-700/70 bg-slate-900/80 p-4 text-sm text-slate-300">
                  {t("home.noUpcomingGame")}
                </div>
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950/40 p-6 sm:p-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/15 px-3 py-1 text-xs font-semibold text-blue-300">
                <Sparkles className="h-3.5 w-3.5" />
                {t("app.tagline")}
              </div>
              <h1 className="text-2xl font-extrabold text-white sm:text-3xl">
                {t("home.welcomeTitle")}
              </h1>
              <p className="max-w-2xl text-sm text-slate-300">{t("home.welcomeBody")}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectorOpen(true)}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--team-primary)] px-5 py-3 text-sm font-bold text-[var(--team-contrast)] shadow-lg transition hover:opacity-90"
            >
              <Star className="h-4 w-4" />
              {t("home.chooseTeamCta")}
            </button>
          </div>
        </section>
      )}

      {/* Week Scoreboard Preview */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white">{t("home.weekGames")}</h2>
            {scoreboardData && (
              <p className="text-xs text-slate-400">
                {scoreboardData.season} • {t("games.week")} {scoreboardData.week} ({region})
              </p>
            )}
          </div>
          <Link
            to="/games"
            className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--team-accent)] hover:underline"
          >
            {t("home.viewAllGames")}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {gamesLoading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-40 animate-pulse rounded-2xl bg-slate-900" />
            ))}
          </div>
        ) : (
          <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {games.slice(0, 6).map((game) => (
              <GameCard key={game.id} game={game} />
            ))}
          </div>
        )}
      </section>

      {/* Latest News Preview */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-bold text-white">{t("home.latestNews")}</h2>
            {favoriteTeam && (
              <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setNewsTab("all")}
                  className={`rounded-lg px-3 py-1 transition ${
                    newsTab === "all" ? "bg-slate-800 text-white" : "text-slate-400"
                  }`}
                >
                  {t("home.tabAll")}
                </button>
                <button
                  type="button"
                  onClick={() => setNewsTab("team")}
                  className={`rounded-lg px-3 py-1 transition ${
                    newsTab === "team" ? "bg-slate-800 text-white" : "text-slate-400"
                  }`}
                >
                  {t("home.tabMyTeam")} ({favoriteTeam})
                </button>
              </div>
            )}
          </div>

          <Link
            to="/news"
            className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--team-accent)] hover:underline"
          >
            {t("home.viewAllNews")}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {newsLoading ? (
          <div className="grid gap-4 md:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-48 animate-pulse rounded-2xl bg-slate-900" />
            ))}
          </div>
        ) : newsData?.items.length ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {newsData.items.map((item) => (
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
                    className="h-40 w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-40 items-center justify-center bg-slate-800/70">
                    <Newspaper className="h-8 w-8 text-slate-600" />
                  </div>
                )}
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300 uppercase">
                        {item.language}
                      </span>
                      <span className="text-slate-400">{item.source}</span>
                      <span className="text-slate-500">
                        {formatRelativeDate(item.published_at, i18n.language)}
                      </span>
                    </div>
                    <h3 className="line-clamp-2 text-sm font-bold text-white group-hover:text-[var(--team-accent)]">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 line-clamp-2 text-xs text-slate-400">
                      {item.description}
                    </p>
                  </div>
                </div>
              </a>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
            {t("home.noTeamNews")}
          </div>
        )}
      </section>

      <TeamSelectorModal isOpen={selectorOpen} onClose={() => setSelectorOpen(false)} />
    </div>
  );
}
