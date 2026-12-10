import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CalendarPlus, ExternalLink, MapPin, PlayCircle, Tv } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { BroadcastBadges } from "../../components/BroadcastBadges";
import { SpoilerScore } from "../../components/SpoilerScore";
import { fetchGameDetail, getGameIcsUrl } from "../../services/api";
import { usePreferencesStore } from "../../store/usePreferencesStore";
import { formatGameDateTime, translateStatLabel } from "../../utils/formatDate";

export function GameDetailPage() {
  const { gameId } = useParams<{ gameId: string }>();
  const { t, i18n } = useTranslation();
  const region = usePreferencesStore((s) => s.region);
  const spoilerFree = usePreferencesStore((s) => s.spoilerFree);
  const revealedGameIds = usePreferencesStore((s) => s.revealedGameIds);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["gameDetail", gameId, region, i18n.language],
    queryFn: () => fetchGameDetail(gameId!, region, i18n.language),
    enabled: Boolean(gameId),
    refetchInterval: (query) =>
      query.state.data?.game.status_state === "in" ? 30_000 : false,
  });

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

  const { game, linescores, team_stats, leaders, scoring_plays } = data;
  const hideSpoilers =
    spoilerFree &&
    (game.status_state === "in" || game.status_state === "post") &&
    !revealedGameIds.includes(game.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/games"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-400 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("gameDetail.back")}
        </Link>

        <a
          href={getGameIcsUrl(game.id, region, i18n.language)}
          download
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:border-[var(--team-accent)]"
        >
          <CalendarPlus className="h-4 w-4 text-[var(--team-accent)]" />
          {t("gameDetail.addToCalendar")}
        </a>
      </div>

      {/* Matchup Header */}
      <section className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            {game.season} • {t("games.week")} {game.week} •{" "}
            {formatGameDateTime(game.date_utc, i18n.language)}
          </span>
          {game.venue && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {game.venue}
              {game.city ? `, ${game.city}` : ""}
            </span>
          )}
        </div>

        <div className="grid items-center gap-6 sm:grid-cols-3">
          {/* Away */}
          <div className="flex items-center gap-4">
            <img
              src={game.away.logo_url}
              alt={game.away.team_name}
              className="h-16 w-16 object-contain"
            />
            <div>
              <div className="text-xl font-extrabold text-white">{game.away.team_name}</div>
              {!spoilerFree && <div className="text-xs text-slate-400">{game.away.record}</div>}
            </div>
          </div>

          {/* Score */}
          <div className="flex flex-col items-center justify-center gap-2 text-center">
            <SpoilerScore
              gameId={game.id}
              statusState={game.status_state}
              awayScore={game.away.score}
              homeScore={game.home.score}
            />
            <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300">
              {game.status_state === "pre"
                ? formatGameDateTime(game.date_utc, i18n.language)
                : game.status_detail}
            </span>
          </div>

          {/* Home */}
          <div className="flex items-center justify-end gap-4 text-right">
            <div>
              <div className="text-xl font-extrabold text-white">{game.home.team_name}</div>
              {!spoilerFree && <div className="text-xs text-slate-400">{game.home.record}</div>}
            </div>
            <img
              src={game.home.logo_url}
              alt={game.home.team_name}
              className="h-16 w-16 object-contain"
            />
          </div>
        </div>
      </section>

      {/* Where to Watch */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <Tv className="h-4 w-4 text-[var(--team-accent)]" />
            {t("gameDetail.whereToWatchTitle")}
          </h2>
          <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-300">
            {t("gameDetail.regionLabel")}: {region}
          </span>
        </div>
        <BroadcastBadges broadcasts={game.broadcasts} detailed />
      </section>

      {/* Linescores */}
      {linescores.length > 0 && !hideSpoilers && (
        <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <h2 className="mb-3 text-base font-bold text-white">{t("gameDetail.linescore")}</h2>
          <table className="w-full text-left text-sm tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400">
                <th className="py-2 pr-4">{t("gameDetail.team")}</th>
                {linescores.map((ls) => (
                  <th key={ls.period} className="px-3 py-2 text-center">
                    {ls.label}
                  </th>
                ))}
                <th className="pl-3 py-2 text-center font-bold text-white">
                  {t("gameDetail.total")}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-slate-800/60">
                <td className="py-2.5 pr-4 font-bold text-white">{game.away.team_abbr}</td>
                {linescores.map((ls) => (
                  <td key={ls.period} className="px-3 py-2.5 text-center text-slate-300">
                    {ls.away_score}
                  </td>
                ))}
                <td className="pl-3 py-2.5 text-center font-extrabold text-white">
                  {game.away.score ?? 0}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-bold text-white">{game.home.team_abbr}</td>
                {linescores.map((ls) => (
                  <td key={ls.period} className="px-3 py-2.5 text-center text-slate-300">
                    {ls.home_score}
                  </td>
                ))}
                <td className="pl-3 py-2.5 text-center font-extrabold text-white">
                  {game.home.score ?? 0}
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      )}

      {/* Stats + Leaders */}
      {!hideSpoilers && (
        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <h2 className="mb-4 text-base font-bold text-white">{t("gameDetail.teamStats")}</h2>
            {team_stats.length === 0 ? (
              <p className="text-sm text-slate-400">{t("gameDetail.noStatsYet")}</p>
            ) : (
              <div className="space-y-3">
                {team_stats.map((row) => (
                  <div
                    key={row.key}
                    className="grid grid-cols-3 items-center rounded-xl bg-slate-950/60 px-3 py-2 text-sm tabular-nums"
                  >
                    <span className="font-bold text-white">{row.away_value}</span>
                    <span className="text-center text-xs text-slate-400">
                      {translateStatLabel(row.key, row.label, i18n.language)}
                    </span>
                    <span className="text-right font-bold text-white">{row.home_value}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <h2 className="mb-4 text-base font-bold text-white">{t("gameDetail.leaders")}</h2>
            {leaders.length === 0 ? (
              <p className="text-sm text-slate-400">{t("gameDetail.noStatsYet")}</p>
            ) : (
              <div className="space-y-2.5">
                {leaders.slice(0, 6).map((leader, idx) => (
                  <div
                    key={`${leader.team_abbr}-${leader.category}-${idx}`}
                    className="flex min-w-0 items-start justify-between gap-3 rounded-xl bg-slate-950/60 px-3.5 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="break-words text-xs font-semibold text-slate-400">
                        {leader.team_abbr} • {leader.category}
                      </div>
                      <div className="break-words font-bold text-white">{leader.player_name}</div>
                    </div>
                    <div className="max-w-[58%] shrink text-right text-xs font-semibold leading-snug break-words text-[var(--team-accent)] tabular-nums">
                      {leader.display_value}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Scoring Plays */}
      {!hideSpoilers && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <h2 className="mb-4 text-base font-bold text-white">{t("gameDetail.scoringPlays")}</h2>
          {scoring_plays.length === 0 ? (
            <p className="text-sm text-slate-400">{t("gameDetail.noScoringPlays")}</p>
          ) : (
            <div className="space-y-2.5">
              {scoring_plays.map((sp, idx) => (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-4 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-sm"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {sp.team_logo && (
                      <img src={sp.team_logo} alt={sp.team_abbr} className="mt-0.5 h-6 w-6 shrink-0 object-contain" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-400">
                        Q{sp.period} • {sp.clock} {sp.play_type ? `• ${sp.play_type}` : ""}
                      </div>
                      <p className="mt-0.5 break-words text-slate-200">{sp.text}</p>
                    </div>
                  </div>
                  <div className="shrink-0 font-bold text-white tabular-nums">
                    {sp.away_score} - {sp.home_score}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Highlights & YouTube */}
      {!hideSpoilers && (data.highlights.length > 0 || data.youtube_highlights_url) && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <PlayCircle className="h-4 w-4 text-[var(--team-accent)]" />
              {t("gameDetail.highlightsTitle")}
            </h2>
            {data.youtube_highlights_url && (
              <a
                href={data.youtube_highlights_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/90 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-rose-500"
              >
                <PlayCircle className="h-4 w-4" />
                {t("gameDetail.youtubeHighlightsBtn")}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          {data.highlights.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.highlights.map((hl) => (
                <a
                  key={hl.id}
                  href={hl.video_url}
                  target="_blank"
                  rel="noreferrer"
                  className="group overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70 transition hover:border-[var(--team-accent)]"
                >
                  {hl.thumbnail_url && (
                    <div className="relative">
                      <img
                        src={hl.thumbnail_url}
                        alt={hl.title}
                        className="h-32 w-full object-cover transition group-hover:scale-[1.02]"
                        loading="lazy"
                      />
                      {hl.duration && (
                        <span className="absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {hl.duration}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="p-3">
                    <div className="line-clamp-2 text-xs font-bold text-white group-hover:text-[var(--team-accent)]">
                      {hl.title}
                    </div>
                  </div>
                </a>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
