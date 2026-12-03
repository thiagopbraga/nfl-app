import { ArrowRight, Flame, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { usePreferencesStore } from "../store/usePreferencesStore";
import type { GameCard as GameCardType } from "../types/nfl";
import { formatGameDateTime } from "../utils/formatDate";
import type { HomeFeaturedKind } from "../utils/homeGames";
import { BroadcastBadges } from "./BroadcastBadges";
import { SpoilerScore } from "./SpoilerScore";

interface FeaturedGameCardProps {
  game: GameCardType;
  kind: HomeFeaturedKind;
}

export function FeaturedGameCard({ game, kind }: FeaturedGameCardProps) {
  const { t, i18n } = useTranslation();
  const favoriteTeam = usePreferencesStore((s) => s.favoriteTeam);
  const spoilerFree = usePreferencesStore((s) => s.spoilerFree);
  const revealedGameIds = usePreferencesStore((s) => s.revealedGameIds);

  const isFavoriteMatchup =
    favoriteTeam !== null &&
    (game.home.team_abbr === favoriteTeam || game.away.team_abbr === favoriteTeam);

  const isLive = game.status_state === "in";
  const isFinal = game.status_state === "post";
  const scoresVisible = !spoilerFree || revealedGameIds.includes(game.id);

  const venueLabel =
    game.venue && game.city ? `${game.venue} • ${game.city}` : game.venue || game.city || "";

  return (
    <Link
      to={`/games/${game.id}`}
      className={`group block min-w-0 max-w-full overflow-hidden rounded-3xl border p-5 transition duration-200 hover:-translate-y-0.5 sm:p-6 ${
        isFavoriteMatchup
          ? "border-[var(--team-accent)] bg-[var(--team-surface-tint)] shadow-xl shadow-black/35"
          : "border-amber-500/40 bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950/25 shadow-xl shadow-black/30 hover:border-amber-400/70"
      }`}
    >
      {/* Top highlight bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 font-bold uppercase tracking-wider text-amber-300">
            {kind === "tnf" ? (
              <Flame className="h-3.5 w-3.5" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {kind === "tnf" ? t("home.tnfLabel") : t("home.featuredNextGame")}
          </span>

          {isLive ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-1 font-semibold text-rose-300">
              <span className="h-2 w-2 rounded-full bg-rose-400 animate-live-dot" />
              {t("games.live")} • {game.status_detail}
            </span>
          ) : isFinal ? (
            <span className="rounded-full bg-slate-800 px-2.5 py-1 font-medium text-slate-300">
              {game.status_detail || t("games.final")}
            </span>
          ) : (
            <span className="rounded-full bg-slate-800/80 px-2.5 py-1 font-semibold text-slate-200">
              {t("home.featuredBadge")}
            </span>
          )}

          {isFavoriteMatchup && (
            <span
              className="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
              style={{
                backgroundColor: "var(--team-primary)",
                color: "var(--team-contrast)",
              }}
            >
              {t("header.myTeam")}
            </span>
          )}
        </div>

        {!isLive && !isFinal && (
          <span className="font-semibold text-slate-200">
            {formatGameDateTime(game.date_utc, i18n.language)}
          </span>
        )}
      </div>

      {/* Teams & Score */}
      <div className="flex flex-col items-center justify-between gap-4 sm:flex-row sm:gap-6">
        {/* Away */}
        <div className="flex min-w-0 w-full flex-1 items-center gap-3.5">
          <img
            src={game.away.logo_url}
            alt={game.away.team_name}
            className="h-14 w-14 shrink-0 object-contain sm:h-16 sm:w-16"
            loading="lazy"
          />
          <div className="min-w-0">
            <div
              className={`truncate text-lg font-extrabold sm:text-xl ${
                isFinal && scoresVisible && game.away.winner ? "text-white" : "text-slate-100"
              }`}
            >
              {game.away.team_abbr}
            </div>
            <div className="truncate text-sm font-medium text-slate-300">
              {game.away.team_name}
            </div>
            {!spoilerFree && game.away.record && (
              <div className="text-xs text-slate-400">({game.away.record})</div>
            )}
          </div>
        </div>

        {/* Center Score / VS */}
        <div className="shrink-0 px-2 text-center">
          <SpoilerScore
            gameId={game.id}
            statusState={game.status_state}
            awayScore={game.away.score}
            homeScore={game.home.score}
          />
        </div>

        {/* Home */}
        <div className="flex min-w-0 w-full flex-1 items-center justify-end gap-3.5 text-right">
          <div className="min-w-0">
            <div
              className={`truncate text-lg font-extrabold sm:text-xl ${
                isFinal && scoresVisible && game.home.winner ? "text-white" : "text-slate-100"
              }`}
            >
              {game.home.team_abbr}
            </div>
            <div className="truncate text-sm font-medium text-slate-300">
              {game.home.team_name}
            </div>
            {!spoilerFree && game.home.record && (
              <div className="text-xs text-slate-400">({game.home.record})</div>
            )}
          </div>
          <img
            src={game.home.logo_url}
            alt={game.home.team_name}
            className="h-14 w-14 shrink-0 object-contain sm:h-16 sm:w-16"
            loading="lazy"
          />
        </div>
      </div>

      {/* Where to watch, venue & details CTA */}
      <div className="mt-4 flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
        <BroadcastBadges broadcasts={game.broadcasts} />
        <div className="flex min-w-0 items-center gap-3 text-xs">
          {venueLabel && (
            <span className="min-w-0 max-w-full truncate text-slate-400">{venueLabel}</span>
          )}
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-amber-300 transition group-hover:translate-x-0.5">
            {t("home.gameDetails")}
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}
