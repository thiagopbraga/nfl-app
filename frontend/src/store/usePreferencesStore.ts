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

interface PreferencesState {
  favoriteTeam: string | null;
  region: RegionCode;
  spoilerFree: boolean;
  revealedGameIds: string[];
  includeEnglishNews: boolean;
  setFavoriteTeam: (abbr: string | null) => void;
  setRegion: (region: RegionCode) => void;
  toggleSpoilerFree: () => void;
  revealGame: (gameId: string) => void;
  clearRevealedGames: () => void;
  setIncludeEnglishNews: (include: boolean) => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      favoriteTeam: null,
      region: detectDefaultRegion(),
      spoilerFree: false,
      revealedGameIds: [],
      includeEnglishNews: true,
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
    }),
    {
      name: "gridiron-hub-preferences",
    }
  )
);
