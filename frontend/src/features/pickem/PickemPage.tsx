import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Cloud, Copy, Lock, Plus, Trophy, UserPlus, Users } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { AuthModal } from "../../components/AuthModal";
import {
  createLeague,
  fetchCloudPicks,
  fetchGames,
  fetchLeagueLeaderboard,
  fetchMyLeagues,
  joinLeague,
  saveCloudPicks,
} from "../../services/api";
import { useAuthStore } from "../../store/useAuthStore";
import { usePreferencesStore } from "../../store/usePreferencesStore";
import { formatGameDateTime, formatWeekLabel } from "../../utils/formatDate";

export function PickemPage() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();

  const region = usePreferencesStore((s) => s.region);
  const picks = usePreferencesStore((s) => s.picks);
  const setPick = usePreferencesStore((s) => s.setPick);
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);

  const [tab, setTab] = useState<"picks" | "leagues">("picks");
  const [week, setWeek] = useState<number | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copyToast, setCopyToast] = useState<{ tone: "ok" | "err"; message: string } | null>(null);
  const copyToastTimer = useRef<number | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [newLeagueName, setNewLeagueName] = useState("");
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [selectedLeagueId, setSelectedLeagueId] = useState<number | null>(null);
  const [leagueError, setLeagueError] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedLeagueId(null);
    setLeagueError(null);
    setPickError(null);
  }, [user?.id]);

  const { data, isLoading } = useQuery({
    queryKey: ["games", "pickem", week, region, i18n.language],
    queryFn: () => fetchGames({ week, region, lang: i18n.language }),
  });

  const games = data?.games ?? [];
  const activeSeason = data?.season;
  const activeWeek = week ?? data?.week ?? 1;

  const { data: cloudPicksData } = useQuery({
    queryKey: ["pickem", "cloudPicks", user?.id, activeSeason, activeWeek],
    queryFn: () => fetchCloudPicks(activeSeason, activeWeek),
    enabled: Boolean(token && activeSeason),
  });

  useEffect(() => {
    if (!cloudPicksData?.picks.length) return;
    for (const p of cloudPicksData.picks) {
      if (picks[p.game_id] !== p.picked_team) {
        setPick(p.game_id, p.picked_team);
      }
    }
  }, [cloudPicksData]);

  const { data: leagues } = useQuery({
    queryKey: ["pickem", "leagues", user?.id],
    queryFn: fetchMyLeagues,
    enabled: Boolean(token),
  });

  const effectiveLeagueId =
    (selectedLeagueId && leagues?.some((l) => l.id === selectedLeagueId)
      ? selectedLeagueId
      : null) ?? (leagues && leagues.length > 0 ? leagues[0].id : null);

  const { data: leaderboard, isLoading: lbLoading } = useQuery({
    queryKey: ["pickem", "leaderboard", effectiveLeagueId, activeSeason, activeWeek],
    queryFn: () => fetchLeagueLeaderboard(effectiveLeagueId!, activeSeason, activeWeek),
    enabled: Boolean(token && effectiveLeagueId && tab === "leagues"),
  });

  const formatPickemError = (err: unknown, fallbackKey: string) => {
    const raw = err instanceof Error ? err.message : t(fallbackKey);
    if (/league invite code not found/i.test(raw)) return t("pickem.errInviteNotFound");
    if (/not a member of this league/i.test(raw)) return t("pickem.errNotMember");
    if (/already started or finished/i.test(raw)) return t("pickem.errGameLocked");
    if (/not part of this matchup/i.test(raw)) return t("pickem.errInvalidTeam");
    return raw;
  };

  const saveCloudMutation = useMutation({
    mutationFn: saveCloudPicks,
    onSuccess: () => {
      setPickError(null);
      queryClient.invalidateQueries({ queryKey: ["pickem", "leaderboard"] });
    },
    onError: (err) => {
      setPickError(formatPickemError(err, "pickem.pickError"));
    },
  });

  const createLeagueMutation = useMutation({
    mutationFn: createLeague,
    onSuccess: (created) => {
      setNewLeagueName("");
      setLeagueError(null);
      setSelectedLeagueId(created.id);
      queryClient.invalidateQueries({ queryKey: ["pickem", "leagues"] });
    },
    onError: (err) => setLeagueError(formatPickemError(err, "common.error")),
  });

  const joinLeagueMutation = useMutation({
    mutationFn: joinLeague,
    onSuccess: (joined) => {
      setInviteCodeInput("");
      setLeagueError(null);
      setSelectedLeagueId(joined.id);
      queryClient.invalidateQueries({ queryKey: ["pickem", "leagues"] });
      queryClient.invalidateQueries({ queryKey: ["pickem", "leaderboard"] });
    },
    onError: (err) => setLeagueError(formatPickemError(err, "common.error")),
  });

  const handleSelectPick = (gameId: string, season: number, gameWeek: number, teamAbbr: string) => {
    setPick(gameId, teamAbbr);
    if (token) {
      saveCloudMutation.mutate([{ game_id: gameId, season, week: gameWeek, picked_team: teamAbbr }]);
    }
  };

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

  const showCopyToast = (tone: "ok" | "err", message: string) => {
    if (copyToastTimer.current) window.clearTimeout(copyToastTimer.current);
    setCopyToast({ tone, message });
    copyToastTimer.current = window.setTimeout(() => setCopyToast(null), 2800);
  };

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
    const summary = lines.join("\n");
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summary);
      } else {
        const area = document.createElement("textarea");
        area.value = summary;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.left = "-9999px";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(area);
        if (!ok) throw new Error("copy command failed");
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
      showCopyToast("ok", t("pickem.copied"));
    } catch (err) {
      console.error("Failed to copy pick'em summary", err);
      showCopyToast("err", t("pickem.copyError"));
    }
  };

  const handleCreateLeague = (e: FormEvent) => {
    e.preventDefault();
    if (!newLeagueName.trim()) return;
    createLeagueMutation.mutate(newLeagueName.trim());
  };

  const handleJoinLeague = (e: FormEvent) => {
    e.preventDefault();
    if (!inviteCodeInput.trim()) return;
    joinLeagueMutation.mutate(inviteCodeInput.trim().toUpperCase());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{t("pickem.title")}</h1>
            {token && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                <Cloud className="h-3 w-3" />
                Sync
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-400">{t("pickem.subtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setTab("picks")}
              className={`rounded-lg px-3 py-1.5 transition ${
                tab === "picks"
                  ? "bg-[var(--team-primary)] text-[var(--team-contrast)]"
                  : "text-slate-400"
              }`}
            >
              {t("pickem.tabPicks")}
            </button>
            <button
              type="button"
              onClick={() => setTab("leagues")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                tab === "leagues"
                  ? "bg-[var(--team-primary)] text-[var(--team-contrast)]"
                  : "text-slate-400"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              {t("pickem.tabLeagues")}
            </button>
          </div>

          <select
            value={activeWeek}
            onChange={(e) => setWeek(Number(e.target.value))}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
          >
            {(data?.available_weeks.length
              ? data.available_weeks
              : Array.from({ length: 18 }, (_, i) => ({
                  week: i + 1,
                  label: `${t("games.week")} ${i + 1}`,
                }))
            ).map((w) => (
              <option key={w.week} value={w.week}>
                {formatWeekLabel(w.label, i18n.language)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {tab === "picks" ? (
        <>
          {/* Stats Summary + Copy */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
            <div className="grid min-w-0 w-full flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="break-words text-xs leading-snug text-slate-400">{t("pickem.correct")}</div>
                <div className="mt-1 text-2xl font-black text-emerald-400 tabular-nums">
                  {stats.correct}
                </div>
              </div>
              <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="break-words text-xs leading-snug text-slate-400">{t("pickem.wrong")}</div>
                <div className="mt-1 text-2xl font-black text-rose-400 tabular-nums">
                  {stats.wrong}
                </div>
              </div>
              <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="break-words text-xs leading-snug text-slate-400">{t("pickem.pending")}</div>
                <div className="mt-1 text-2xl font-black text-amber-300 tabular-nums">
                  {stats.pending}
                </div>
              </div>
              <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="break-words text-xs leading-snug text-slate-400">{t("pickem.accuracy")}</div>
                <div className="mt-1 flex items-center gap-1.5 text-2xl font-black text-white tabular-nums">
                  <Trophy className="h-5 w-5 text-amber-400" />
                  {stats.accuracy}%
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopySummary}
              disabled={stats.pickedCount === 0}
              className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-center text-xs font-bold text-white transition hover:border-[var(--team-accent)] disabled:opacity-50 lg:w-auto lg:self-center"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              {copied ? t("pickem.copied") : t("pickem.copySummary")}
            </button>
          </div>

          {pickError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {pickError}
            </div>
          )}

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
                        <span className="font-semibold text-[var(--team-accent)]">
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
                            onClick={() => handleSelectPick(g.id, g.season, g.week, side.team_abbr)}
                            className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-left transition ${
                              isPicked
                                ? "border-[var(--team-accent)] bg-[var(--team-surface-tint)] ring-1 ring-[var(--team-accent)]"
                                : "border-slate-800 bg-slate-950/60 hover:border-slate-600"
                            } disabled:cursor-not-allowed disabled:opacity-85`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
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
        </>
      ) : !token ? (
        <div className="rounded-3xl border border-slate-800 bg-slate-900/75 p-8 text-center">
          <Users className="mx-auto h-10 w-10 text-[var(--team-accent)]" />
          <h2 className="mt-3 text-lg font-extrabold text-white">{t("pickem.loginRequiredTitle")}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
            {t("pickem.loginRequiredBody")}
          </p>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="mt-4 rounded-xl bg-[var(--team-primary)] px-5 py-2.5 text-sm font-bold text-[var(--team-contrast)] hover:opacity-90"
          >
            {t("auth.loginBtn")} / {t("auth.registerTab")}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Create / Join League */}
          <div className="grid gap-4 md:grid-cols-2">
            <form
              onSubmit={handleCreateLeague}
              className="flex gap-2 rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
            >
              <input
                type="text"
                value={newLeagueName}
                onChange={(e) => setNewLeagueName(e.target.value)}
                placeholder={t("pickem.createLeaguePlaceholder")}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-[var(--team-accent)] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--team-primary)] px-4 py-2 text-xs font-bold text-[var(--team-contrast)] hover:opacity-90"
              >
                <Plus className="h-4 w-4" />
                {t("pickem.createBtn")}
              </button>
            </form>

            <form
              onSubmit={handleJoinLeague}
              className="flex gap-2 rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
            >
              <input
                type="text"
                value={inviteCodeInput}
                onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                placeholder={t("pickem.joinCodePlaceholder")}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm uppercase text-white focus:border-[var(--team-accent)] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:border-[var(--team-accent)]"
              >
                <UserPlus className="h-4 w-4" />
                {t("pickem.joinBtn")}
              </button>
            </form>
          </div>

          {leagueError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {leagueError}
            </div>
          )}

          {/* League Selector & Leaderboard */}
          {!leagues?.length ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
              {t("pickem.noLeagues")}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {leagues.map((lg) => (
                    <button
                      key={lg.id}
                      type="button"
                      onClick={() => setSelectedLeagueId(lg.id)}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                        effectiveLeagueId === lg.id
                          ? "border-[var(--team-accent)] bg-[var(--team-surface-tint)] text-white"
                          : "border-slate-800 bg-slate-900 text-slate-300"
                      }`}
                    >
                      {lg.name} ({lg.member_count})
                    </button>
                  ))}
                </div>

                {leaderboard && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(leaderboard.league.invite_code);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:border-[var(--team-accent)]"
                  >
                    {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {t("pickem.inviteCode")}: <span className="text-[var(--team-accent)]">{leaderboard.league.invite_code}</span>
                  </button>
                )}
              </div>

              {lbLoading || !leaderboard ? (
                <div className="h-44 animate-pulse rounded-2xl bg-slate-900" />
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                  <table className="w-full text-left text-sm tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-800 text-xs text-slate-400">
                        <th className="py-2 pr-3">#</th>
                        <th className="py-2 pr-3">{t("pickem.player")}</th>
                        <th className="px-3 py-2 text-center">{t("pickem.correct")}</th>
                        <th className="px-3 py-2 text-center">{t("pickem.wrong")}</th>
                        <th className="px-3 py-2 text-center">{t("pickem.pending")}</th>
                        <th className="pl-3 py-2 text-right">{t("pickem.accuracy")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leaderboard.entries.map((entry) => (
                        <tr
                          key={entry.user_id}
                          className={`border-b border-slate-800/50 ${
                            entry.user_id === user?.id ? "bg-[var(--team-surface-tint)]" : ""
                          }`}
                        >
                          <td className="py-3 pr-3 font-extrabold text-amber-300">#{entry.rank}</td>
                          <td className="py-3 pr-3 font-bold text-white">
                            {entry.display_name}{" "}
                            {entry.favorite_team && (
                              <span className="ml-1 text-xs font-normal text-slate-400">
                                ({entry.favorite_team})
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-center font-bold text-emerald-400">
                            {entry.correct}
                          </td>
                          <td className="px-3 py-3 text-center text-rose-400">{entry.wrong}</td>
                          <td className="px-3 py-3 text-center text-amber-300">{entry.pending}</td>
                          <td className="pl-3 py-3 text-right font-bold text-white">
                            {entry.accuracy}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} />

      {copyToast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-24 left-1/2 z-50 w-[min(92vw,24rem)] -translate-x-1/2 rounded-xl border px-4 py-3 text-center text-sm font-semibold shadow-xl ${
            copyToast.tone === "ok"
              ? "border-emerald-500/40 bg-emerald-950 text-emerald-100"
              : "border-rose-500/40 bg-rose-950 text-rose-100"
          }`}
        >
          {copyToast.message}
        </div>
      )}
    </div>
  );
}
