import { useEffect, type ReactNode } from "react";
import { usePreferencesStore } from "../store/usePreferencesStore";
import { applyTeamTheme } from "../theme/teamThemes";

export function TeamThemeProvider({ children }: { children: ReactNode }) {
  const favoriteTeam = usePreferencesStore((s) => s.favoriteTeam);

  useEffect(() => {
    applyTeamTheme(favoriteTeam);
  }, [favoriteTeam]);

  return <>{children}</>;
}
