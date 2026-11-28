import { useQuery } from "@tanstack/react-query";
import { Check, Copy, Lock, Trophy } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { fetchGames } from "../../services/api";
import { usePreferencesStore } from "../../store/usePreferencesStore";
import { formatGameDateTime } from "../../utils/formatDate";

export function PickemPage() {
  const { t, i18n } = useTranslation();
  const region = usePreferencesStore((s) => s.region);
  const picks = usePreferencesStore((s) => s.picks);
  const setPick = usePreferencesStore((s) => s.setPick);

  const [week, setWeek] = useState<number | undefined>(undefined);
  const [copied, setCopied] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["games", "pickem", week, region, i18n.language],
    queryFn: () => fetchGames({ week, region, lang: i18n.language }),
  });

  const games = data?.games ?? [];
  const activeWeek = week ?? data?.week ?? 1;

  const stats = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let pending = 0;
    let pickedCount = 0;

    for (const g of games) {
      const myPick = picks[g.id];
      if (!myPick) continue;
      pickedCount += 1;
      if (g.status_state === "post") {
        const winnerAbbr = g.home.winner
          ? g.home.team_abbr
          : g.away.winner
            ? g.away.team_abbr
            : null;
        if (winnerAbbr && winnerAbbr === myPick) correct += 1;
        else if (winnerAbbr) wrong += 1;
        else pending += 1;
      } else {
        pending += 1;
      }
    }

    const finishedPicks = correct + wrong;
    const accuracy = finishedPicks > 0 ? Math.round((correct / finishedPicks) * 100) : 0;
    return { correct, wrong, pending, pickedCount, accuracy };
  }, [games, picks]);

  const handleCopySummary = async () => {
    const lines = [
      `Gridiron Hub Pick'em — ${data?.season ?? ""} ${t("games.week")} ${activeWeek}`,
      `${t("pickem.record")}: ${stats.correct}-${stats.wrong} (${stats.accuracy}%)`,
      "",
    ];
    for (const g of games) {
      const pick = picks[g.id];
      if (!pick) continue;
      lines.push(`• ${g.away.team_abbr} @ ${g.home.team_abbr} -> ${pick}`);
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback silencioso caso clipboard esteja bloqueado
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{t("pickem.title")}</h1>
          <p className="mt-1 text-sm text-slate-400">{t("pickem.subtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activeWeek}
            onChange={(e) => setWeek(Number(e.target.value))}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
          >
            {(data?.available_weeks.length
              ? data.available_weeks
              : Array.from({ length: 18 }, (_, i) => ({
                  week: i + 1,
                  label: `${t("games.week")} ${i + 1}`,
                }))
            ).map((w) => (
              <option key={w.week} value={w.week}>
                {w.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCopySummary}
            disabled={stats.pickedCount === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--team-primary)] px-4 py-2 text-xs font-bold text-[var(--team-contrast)] transition hover:opacity-90 disabled:opacity-50"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? t("pickem.copied") : t("pickem.copySummary")}
          </button>
        </div>
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="text-xs text-slate-400">{t("pickem.correct")}</div>
          <div className="mt-1 text-2xl font-black text-emerald-400 tabular-nums">
            {stats.correct}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="text-xs text-slate-400">{t("pickem.wrong")}</div>
          <div className="mt-1 text-2xl font-black text-rose-400 tabular-nums">
            {stats.wrong}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="text-xs text-slate-400">{t("pickem.pending")}</div>
          <div className="mt-1 text-2xl font-black text-amber-300 tabular-nums">
            {stats.pending}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="text-xs text-slate-400">{t("pickem.accuracy")}</div>
          <div className="mt-1 flex items-center gap-1.5 text-2xl font-black text-white tabular-nums">
            <Trophy className="h-5 w-5 text-amber-400" />
            {stats.accuracy}%
          </div>
        </div>
      </div>

      {/* Matchup Picks */}
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl bg-slate-900" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {games.map((g) => {
            const locked = g.status_state !== "pre";
            const picked = picks[g.id];
            return (
              <div
                key={g.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
              >
                <div className="mb-3 flex items-center justify-between text-xs text-slate-400">
                  <span>{formatGameDateTime(g.date_utc, i18n.language)}</span>
                  {locked ? (
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <Lock className="h-3 w-3" />
                      {g.status_detail}
                    </span>
                  ) : (
                    <span className="text-[var(--team-accent)] font-semibold">
                      {t("pickem.tapToPick")}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {[g.away, g.home].map((side) => {
                    const isPicked = picked === side.team_abbr;
                    const isWinner = g.status_state === "post" && side.winner;
                    return (
                      <button
                        key={side.team_abbr}
                        type="button"
                        disabled={locked}
                        onClick={() => setPick(g.id, side.team_abbr)}
                        className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-left transition ${
                          isPicked
                            ? "border-[var(--team-accent)] bg-[var(--team-surface-tint)] ring-1 ring-[var(--team-accent)]"
                            : "border-slate-800 bg-slate-950/60 hover:border-slate-600"
                        } disabled:cursor-not-allowed disabled:opacity-85`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={side.logo_url}
                            alt={side.team_abbr}
                            className="h-8 w-8 shrink-0 object-contain"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-extrabold text-white">
                              {side.team_abbr}
                            </div>
                            <div className="truncate text-[11px] text-slate-400">
                              {side.short_name}
                            </div>
                          </div>
                        </div>

                        {g.status_state === "post" ? (
                          <span
                            className={`text-sm font-black tabular-nums ${
                              isWinner ? "text-emerald-400" : "text-slate-400"
                            }`}
                          >
                            {side.score ?? 0}
                          </span>
                        ) : isPicked ? (
                          <Check className="h-4 w-4 shrink-0 text-[var(--team-accent)]" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
