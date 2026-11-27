import { Eye } from "lucide-react";
import { useTranslation } from "react-i18next";
import { usePreferencesStore } from "../store/usePreferencesStore";

interface SpoilerScoreProps {
  gameId: string;
  statusState: string;
  awayScore: number | null;
  homeScore: number | null;
  compact?: boolean;
}

export function SpoilerScore({
  gameId,
  statusState,
  awayScore,
  homeScore,
  compact = false,
}: SpoilerScoreProps) {
  const { t } = useTranslation();
  const spoilerFree = usePreferencesStore((s) => s.spoilerFree);
  const revealedGameIds = usePreferencesStore((s) => s.revealedGameIds);
  const revealGame = usePreferencesStore((s) => s.revealGame);

  const isStarted = statusState === "in" || statusState === "post";
  const isHidden = spoilerFree && isStarted && !revealedGameIds.includes(gameId);

  if (!isStarted) {
    return (
      <span className="text-sm font-medium text-slate-400 tabular-nums">vs</span>
    );
  }

  if (isHidden) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          revealGame(gameId);
        }}
        title={t("games.spoilerHidden")}
        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20"
      >
        <Eye className="h-3.5 w-3.5" />
        <span>{compact ? "•• - ••" : t("games.revealScore")}</span>
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2 font-bold tabular-nums text-white">
      <span className={compact ? "text-lg" : "text-2xl"}>{awayScore ?? 0}</span>
      <span className="text-slate-500">-</span>
      <span className={compact ? "text-lg" : "text-2xl"}>{homeScore ?? 0}</span>
    </div>
  );
}
