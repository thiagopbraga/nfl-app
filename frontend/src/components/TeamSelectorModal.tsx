import { useQuery } from "@tanstack/react-query";
import { Check, Search, Star, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { fetchTeams } from "../services/api";
import { usePreferencesStore } from "../store/usePreferencesStore";

interface TeamSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function TeamSelectorModal({ isOpen, onClose }: TeamSelectorModalProps) {
  const { t } = useTranslation();
  const favoriteTeam = usePreferencesStore((s) => s.favoriteTeam);
  const setFavoriteTeam = usePreferencesStore((s) => s.setFavoriteTeam);

  const [search, setSearch] = useState("");
  const [conference, setConference] = useState<"ALL" | "AFC" | "NFC">("ALL");

  const { data } = useQuery({
    queryKey: ["teams"],
    queryFn: fetchTeams,
    staleTime: 1000 * 60 * 30,
    enabled: isOpen,
  });

  const filteredTeams = useMemo(() => {
    const list = data?.teams ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((team) => {
      if (conference !== "ALL" && team.conference !== conference) return false;
      if (!q) return true;
      return (
        team.name.toLowerCase().includes(q) ||
        team.abbr.toLowerCase().includes(q) ||
        team.city.toLowerCase().includes(q)
      );
    });
  }, [data?.teams, search, conference]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 p-5">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Star className="h-5 w-5 text-amber-400" />
              {t("teamModal.title")}
            </h2>
            <p className="mt-1 text-sm text-slate-400">{t("teamModal.subtitle")}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label={t("teamModal.close")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-800 px-5 py-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("teamModal.searchPlaceholder")}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pr-3 pl-9 text-sm text-white placeholder-slate-500 focus:border-[var(--team-accent)] focus:outline-none"
            />
          </div>

          <div className="flex rounded-xl border border-slate-700 bg-slate-950 p-1 text-xs font-semibold">
            {(["ALL", "AFC", "NFC"] as const).map((conf) => (
              <button
                key={conf}
                type="button"
                onClick={() => setConference(conf)}
                className={`rounded-lg px-3 py-1.5 transition ${
                  conference === conf
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {conf === "ALL" ? t("teamModal.all") : conf}
              </button>
            ))}
          </div>
        </div>

        {/* Teams Grid */}
        <div className="grid grid-cols-1 gap-2 overflow-y-auto p-5 sm:grid-cols-2">
          {filteredTeams.map((team) => {
            const isSelected = favoriteTeam === team.abbr;
            return (
              <button
                key={team.abbr}
                type="button"
                onClick={() => {
                  setFavoriteTeam(team.abbr);
                  onClose();
                }}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? "border-[var(--team-accent)] bg-slate-800/90"
                    : "border-slate-800 bg-slate-950/60 hover:border-slate-600 hover:bg-slate-800/50"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="h-8 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: team.primary_color }}
                  />
                  <img
                    src={team.logo_url}
                    alt={team.name}
                    className="h-9 w-9 shrink-0 object-contain"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-white">
                      {team.name}
                    </div>
                    <div className="text-xs text-slate-400">
                      {team.conference} {team.division} {team.record ? `• ${team.record}` : ""}
                    </div>
                  </div>
                </div>
                {isSelected && <Check className="h-4 w-4 shrink-0 text-[var(--team-accent)]" />}
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-800 px-5 py-3">
          {favoriteTeam ? (
            <button
              type="button"
              onClick={() => {
                setFavoriteTeam(null);
                onClose();
              }}
              className="text-xs font-medium text-rose-400 hover:text-rose-300"
            >
              {t("teamModal.removeFavorite")}
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
          >
            {t("teamModal.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
