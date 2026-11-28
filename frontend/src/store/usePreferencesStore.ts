import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { RegionCode } from "../types/nfl";

function detectDefaultRegion(): RegionCode {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const lang = navigator.language || "";
    if (tz.includes("Sao_Paulo") || tz.includes("America/Fortaleza") || lang.toLowerCase().startsWith("pt")) {
      return "BR";
    }
    return "US";
  } catch {
    return "BR";
  }
}

export interface NotificationPrefs {
  enabled: boolean;
  kickoff: boolean;
  news: boolean;
  finalScore: boolean;
}

interface PreferencesState {
  favoriteTeam: string | null;
  region: RegionCode;
  spoilerFree: boolean;
  revealedGameIds: string[];
  includeEnglishNews: boolean;
  picks: Record<string, string>;
  notificationPrefs: NotificationPrefs;
  setFavoriteTeam: (abbr: string | null) => void;
  setRegion: (region: RegionCode) => void;
  toggleSpoilerFree: () => void;
  revealGame: (gameId: string) => void;
  clearRevealedGames: () => void;
  setIncludeEnglishNews: (include: boolean) => void;
  setPick: (gameId: string, teamAbbr: string) => void;
  clearPicksForGames: (gameIds: string[]) => void;
  updateNotificationPrefs: (partial: Partial<NotificationPrefs>) => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      favoriteTeam: null,
      region: detectDefaultRegion(),
      spoilerFree: false,
      revealedGameIds: [],
      includeEnglishNews: true,
      picks: {},
      notificationPrefs: {
        enabled: false,
        kickoff: true,
        news: true,
        finalScore: true,
      },
      setFavoriteTeam: (abbr) => set({ favoriteTeam: abbr }),
      setRegion: (region) => set({ region }),
      toggleSpoilerFree: () =>
        set((state) => ({
          spoilerFree: !state.spoilerFree,
          revealedGameIds: !state.spoilerFree ? [] : state.revealedGameIds,
        })),
      revealGame: (gameId) =>
        set((state) => ({
          revealedGameIds: state.revealedGameIds.includes(gameId)
            ? state.revealedGameIds
            : [...state.revealedGameIds, gameId],
        })),
      clearRevealedGames: () => set({ revealedGameIds: [] }),
      setIncludeEnglishNews: (include) => set({ includeEnglishNews: include }),
      setPick: (gameId, teamAbbr) =>
        set((state) => ({
          picks: { ...state.picks, [gameId]: teamAbbr },
        })),
      clearPicksForGames: (gameIds) =>
        set((state) => {
          const next = { ...state.picks };
          for (const gid of gameIds) delete next[gid];
          return { picks: next };
        }),
      updateNotificationPrefs: (partial) =>
        set((state) => ({
          notificationPrefs: { ...state.notificationPrefs, ...partial },
        })),
    }),
    {
      name: "gridiron-hub-preferences",
    }
  )
);
