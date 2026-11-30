import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usePreferencesStore } from "../store/usePreferencesStore";
import type { GameCard as GameCardType } from "../types/nfl";
import { formatGameDateTime } from "../utils/formatDate";
import { BroadcastBadges } from "./BroadcastBadges";
import { SpoilerScore } from "./SpoilerScore";

interface GameCardProps {
  game: GameCardType;
}

export function GameCard({ game }: GameCardProps) {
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

  return (
    <Link
      to={`/games/${game.id}`}
      className={`group block min-w-0 max-w-full overflow-hidden rounded-2xl border p-4 transition duration-200 hover:-translate-y-0.5 ${
        isFavoriteMatchup
          ? "border-[var(--team-accent)] bg-[var(--team-surface-tint)] shadow-lg shadow-black/30"
          : "border-slate-800 bg-slate-900/75 hover:border-slate-600"
      }`}
    >
      {/* Top status bar */}
      <div className="mb-3 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          {isLive ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-0.5 font-semibold text-rose-300">
              <span className="h-2 w-2 rounded-full bg-rose-400 animate-live-dot" />
              {t("games.live")} • {game.status_detail}
            </span>
          ) : isFinal ? (
            <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-medium text-slate-300">
              {game.status_detail || t("games.final")}
            </span>
          ) : (
            <span className="font-medium text-slate-300">
              {formatGameDateTime(game.date_utc, i18n.language)}
            </span>
          )}
        </div>

        {isFavoriteMatchup && (
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
            style={{
              backgroundColor: "var(--team-primary)",
              color: "var(--team-contrast)",
            }}
          >
            {t("header.myTeam")}
          </span>
        )}
      </div>

      {/* Teams & Score */}
      <div className="flex items-center justify-between gap-3">
        {/* Away */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <img
            src={game.away.logo_url}
            alt={game.away.team_name}
            className="h-10 w-10 shrink-0 object-contain"
            loading="lazy"
          />
          <div className="min-w-0">
            <div
              className={`truncate text-sm font-bold ${
                isFinal && scoresVisible && game.away.winner ? "text-white" : "text-slate-200"
              }`}
            >
              {game.away.team_abbr}
            </div>
            <div className="truncate text-xs text-slate-400">
              {game.away.short_name} {!spoilerFree && game.away.record ? `(${game.away.record})` : ""}
            </div>
          </div>
        </div>

        {/* Center Score / VS */}
        <div className="shrink-0 px-1 text-center">
          <SpoilerScore
            gameId={game.id}
            statusState={game.status_state}
            awayScore={game.away.score}
            homeScore={game.home.score}
            compact
          />
        </div>

        {/* Home */}
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2.5 text-right">
          <div className="min-w-0">
            <div
              className={`truncate text-sm font-bold ${
                isFinal && scoresVisible && game.home.winner ? "text-white" : "text-slate-200"
              }`}
            >
              {game.home.team_abbr}
            </div>
            <div className="truncate text-xs text-slate-400">
              {!spoilerFree && game.home.record ? `(${game.home.record}) ` : ""}
              {game.home.short_name}
            </div>
          </div>
          <img
            src={game.home.logo_url}
            alt={game.home.team_name}
            className="h-10 w-10 shrink-0 object-contain"
            loading="lazy"
          />
        </div>
      </div>

      {/* Where to watch & venue */}
      <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
        <BroadcastBadges broadcasts={game.broadcasts} />
        {game.venue && (
          <span className="min-w-0 max-w-full truncate text-[11px] text-slate-500">{game.venue}</span>
        )}
      </div>
    </Link>
  );
}
