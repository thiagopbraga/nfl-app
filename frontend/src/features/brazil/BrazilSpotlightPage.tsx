import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Flag, Globe2, Lock, RotateCcw, Save, Tv } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { BroadcastBadges } from "../../components/BroadcastBadges";
import { GameCard } from "../../components/GameCard";
import {
  deleteBroadcastOverride,
  fetchBrazilSpotlight,
  fetchBroadcastOverrides,
  fetchGames,
  saveBroadcastOverride,
} from "../../services/api";
import { useAuthStore } from "../../store/useAuthStore";
import { formatGameDateTime } from "../../utils/formatDate";

export function BrazilSpotlightPage() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const authUser = useAuthStore((s) => s.user);
  const isAdmin = Boolean(authUser?.is_admin);

  const [draftProviders, setDraftProviders] = useState<Record<string, string[]>>({});
  const [savedGameId, setSavedGameId] = useState<string | null>(null);
  const [curationError, setCurationError] = useState<string | null>(null);

  const { data: spotlight, isLoading } = useQuery({
    queryKey: ["brazilSpotlight", i18n.language],
    queryFn: () => fetchBrazilSpotlight(i18n.language),
  });

  const { data: overridesData } = useQuery({
    queryKey: ["broadcastOverrides"],
    queryFn: fetchBroadcastOverrides,
  });

  const { data: scoreboardData } = useQuery({
    queryKey: ["games", "brazilCuration", i18n.language],
    queryFn: () => fetchGames({ region: "BR", lang: i18n.language }),
  });

  const saveMutation = useMutation({
    mutationFn: ({ gameId, providers }: { gameId: string; providers: string[] }) =>
      saveBroadcastOverride(gameId, providers),
    onSuccess: (_, vars) => {
      setCurationError(null);
      setSavedGameId(vars.gameId);
      setTimeout(() => setSavedGameId(null), 2000);
      queryClient.invalidateQueries({ queryKey: ["broadcastOverrides"] });
      queryClient.invalidateQueries({ queryKey: ["games"] });
    },
    onError: (err) => {
      setCurationError(err instanceof Error ? err.message : t("common.error"));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteBroadcastOverride,
    onSuccess: (_, gameId) => {
      setCurationError(null);
      setDraftProviders((prev) => {
        const next = { ...prev };
        delete next[gameId];
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ["broadcastOverrides"] });
      queryClient.invalidateQueries({ queryKey: ["games"] });
    },
    onError: (err) => {
      setCurationError(err instanceof Error ? err.message : t("common.error"));
    },
  });

  const overrideMap = new Map(
    (overridesData?.overrides ?? []).map((ov) => [ov.game_id, ov.providers])
  );
  const providersList = overridesData?.providers ?? [];

  const getSelectedProviders = (gameId: string, defaultIds: string[]) => {
    if (draftProviders[gameId]) return draftProviders[gameId];
    if (overrideMap.has(gameId)) return overrideMap.get(gameId)!;
    return defaultIds;
  };

  const toggleProvider = (gameId: string, defaultIds: string[], providerId: string) => {
    const current = getSelectedProviders(gameId, defaultIds);
    const next = current.includes(providerId)
      ? current.filter((p) => p !== providerId)
      : [...current, providerId];
    if (next.length > 0) {
      setDraftProviders((prev) => ({ ...prev, [gameId]: next }));
    }
  };

  return (
    <div className="min-w-0 space-y-8 overflow-x-hidden">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-white sm:text-3xl">
          <Flag className="h-7 w-7 shrink-0 text-emerald-400" />
          {t("brazil.title")}
        </h1>
        <p className="mt-1 text-sm text-slate-400">{t("brazil.subtitle")}</p>
      </div>

      {/* Section 1: Brazilian Players */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-white">{t("brazil.playersTitle")}</h2>
        {isLoading ? (
          <div className="h-44 animate-pulse rounded-2xl bg-slate-900" />
        ) : (
          <div className="grid min-w-0 gap-6">
            {(spotlight?.players ?? []).map((player) => (
              <div
                key={player.id}
                className="grid min-w-0 gap-6 overflow-hidden rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/30 via-slate-900 to-slate-900 p-5 sm:p-6 lg:grid-cols-3"
              >
                <div className="min-w-0 space-y-3 lg:col-span-2">
                  <div className="flex items-center gap-3 sm:gap-4">
                    <img
                      src={player.team_logo}
                      alt={player.team_name}
                      className="h-12 w-12 shrink-0 object-contain sm:h-14 sm:w-14"
                    />
                    <div className="min-w-0">
                      <div className="break-words text-xs font-bold uppercase tracking-wider text-emerald-300">
                        #{player.jersey} • {player.position} • {player.birthplace}
                      </div>
                      <h3 className="text-xl font-black text-white sm:text-2xl">{player.name}</h3>
                      <Link
                        to={`/teams/${player.team_abbr}`}
                        className="text-xs font-semibold text-slate-300 hover:text-[var(--team-accent)] hover:underline"
                      >
                        {player.team_name} {player.team_record ? `(${player.team_record})` : ""}
                      </Link>
                    </div>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-300">{player.bio}</p>
                  <ul className="space-y-1 text-xs text-slate-300">
                    {player.milestones.map((m, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="min-w-0">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    {t("brazil.playerNextGame")}
                  </div>
                  {player.next_game ? (
                    <GameCard game={player.next_game} />
                  ) : (
                    <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
                      {t("home.noUpcomingGame")}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: International Series */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white">
          <Globe2 className="h-5 w-5 shrink-0 text-sky-400" />
          {t("brazil.intlTitle")}
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {(spotlight?.international_highlights ?? []).map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-sky-300">{item.location}</span>
                <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                  {item.tag}
                </span>
              </div>
              <h3 className="text-base font-extrabold text-white">{item.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{item.description}</p>
            </div>
          ))}
        </div>

        {(spotlight?.international_games.length ?? 0) > 0 && (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {spotlight!.international_games.map((g) => (
              <GameCard key={g.id} game={g} />
            ))}
          </div>
        )}
      </section>

      {/* Section 3: Weekly BR Broadcast Curation */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Tv className="h-5 w-5 shrink-0 text-[var(--team-accent)]" />
              {t("brazil.curationTitle")}
            </h2>
            <p className="mt-1 text-xs text-slate-400">{t("brazil.curationSubtitle")}</p>
          </div>
          {!isAdmin && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300">
              <Lock className="h-3.5 w-3.5 text-amber-400" />
              {t("brazil.adminOnly")}
            </span>
          )}
        </div>

        {curationError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            {curationError}
          </div>
        )}

        <div className="space-y-3">
          {(scoreboardData?.games ?? []).map((game) => {
            const defaultIds = game.broadcasts.map((b) => b.id);
            const selected = getSelectedProviders(game.id, defaultIds);
            const hasOverride = overrideMap.has(game.id);

            return (
              <div
                key={game.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 lg:flex-row lg:items-center"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm font-extrabold text-white">{game.short_name}</span>
                  <span className="text-xs text-slate-400">
                    {game.status_state === "pre"
                      ? formatGameDateTime(game.date_utc, i18n.language)
                      : game.status_detail}
                  </span>
                  {hasOverride && (
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      {t("brazil.customTag")}
                    </span>
                  )}
                </div>

                {isAdmin ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {providersList.map((prov) => {
                      const checked = selected.includes(prov.id);
                      return (
                        <label
                          key={prov.id}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                            checked
                              ? "border-[var(--team-accent)] bg-[var(--team-surface-tint)] text-white"
                              : "border-slate-700 bg-slate-950 text-slate-400"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleProvider(game.id, defaultIds, prov.id)}
                            className="accent-[var(--team-primary)]"
                          />
                          {prov.name}
                        </label>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => saveMutation.mutate({ gameId: game.id, providers: selected })}
                      className="inline-flex items-center gap-1 rounded-xl bg-[var(--team-primary)] px-3 py-1.5 text-xs font-bold text-[var(--team-contrast)] hover:opacity-90"
                    >
                      {savedGameId === game.id ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      {savedGameId === game.id ? t("brazil.saved") : t("brazil.saveBtn")}
                    </button>

                    {hasOverride && (
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(game.id)}
                        aria-label={t("brazil.resetBtn")}
                        title={t("brazil.resetBtn")}
                        className="rounded-xl border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  <BroadcastBadges broadcasts={game.broadcasts} />
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
