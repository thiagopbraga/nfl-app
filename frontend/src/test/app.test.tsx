import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { BroadcastBadges } from "../components/BroadcastBadges";
import { GameCard } from "../components/GameCard";
import { SpoilerScore } from "../components/SpoilerScore";
import i18n from "../i18n";
import { usePreferencesStore } from "../store/usePreferencesStore";
import { applyTeamTheme, getContrastTextColor } from "../theme/teamThemes";
import {
  formatCalendarDate,
  formatNflPct,
  formatOrdinalRank,
  formatStandingSummary,
  formatWeekLabel,
  translateStatLabel,
} from "../utils/formatDate";

describe("Gridiron Hub Frontend Core", () => {
  beforeEach(async () => {
    localStorage.clear();
    usePreferencesStore.setState({
      favoriteTeam: null,
      region: "BR",
      spoilerFree: false,
      revealedGameIds: [],
      includeEnglishNews: true,
      picks: {},
    });
    await i18n.changeLanguage("pt-BR");
  });

  it("hides scores when spoilerFree is enabled and reveals on click", () => {
    usePreferencesStore.setState({ spoilerFree: true, revealedGameIds: [] });

    render(
      <I18nextProvider i18n={i18n}>
        <SpoilerScore gameId="401772001" statusState="post" awayScore={24} homeScore={27} />
      </I18nextProvider>
    );

    expect(screen.queryByText("24")).not.toBeInTheDocument();
    expect(screen.queryByText("27")).not.toBeInTheDocument();

    const revealBtn = screen.getByRole("button");
    fireEvent.click(revealBtn);

    expect(screen.getByText("24")).toBeInTheDocument();
    expect(screen.getByText("27")).toBeInTheDocument();
  });

  it("renders compact and detailed BroadcastBadges with external links", () => {
    const broadcasts = [
      {
        id: "dazn_gamepass",
        name: "NFL Game Pass (DAZN)",
        type: "streaming",
        url: "https://www.dazn.com",
        note: "Todos os jogos ao vivo",
        region: "BR",
      },
      {
        id: "espn_disney",
        name: "ESPN / Disney+",
        type: "tv_streaming",
        url: "https://www.disneyplus.com",
        note: "Horário nobre",
        region: "BR",
      },
    ];

    const { rerender } = render(<BroadcastBadges broadcasts={broadcasts} />);
    expect(screen.getByText("NFL Game Pass (DAZN)")).toBeInTheDocument();
    expect(screen.getByText("ESPN / Disney+")).toBeInTheDocument();

    rerender(<BroadcastBadges broadcasts={broadcasts} detailed />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("target", "_blank");
    expect(links[0]).toHaveAttribute("href", "https://www.dazn.com");
  });

  it("applies team theme CSS variables and calculates accessible contrast", () => {
    applyTeamTheme("KC");
    const root = document.documentElement;
    expect(root.style.getPropertyValue("--team-primary")).toBe("#E31837");
    expect(getContrastTextColor("#E31837")).toBe("#ffffff");
    expect(getContrastTextColor("#FFB612")).toBe("#090d16");
  });

  it("updates favoriteTeam, region, spoilerFree and picks in preferences store", () => {
    const store = usePreferencesStore.getState();
    store.setFavoriteTeam("CHI");
    store.setRegion("US");
    store.toggleSpoilerFree();
    store.setPick("game-1", "CHI");

    const updated = usePreferencesStore.getState();
    expect(updated.favoriteTeam).toBe("CHI");
    expect(updated.region).toBe("US");
    expect(updated.spoilerFree).toBe(true);
    expect(updated.picks["game-1"]).toBe("CHI");
  });

  it("switches i18n language cleanly between pt-BR and en-US", async () => {
    expect(i18n.t("nav.games")).toBe("Jogos");
    await i18n.changeLanguage("en-US");
    expect(i18n.t("nav.games")).toBe("Games");
    await i18n.changeLanguage("pt-BR");
    expect(i18n.t("nav.playoffs")).toBe("Playoffs");
  });

  it("formats NFL PCT, week labels, standing summaries, stat labels, and calendar dates correctly", () => {
    expect(formatNflPct(0.727)).toBe(".727");
    expect(formatNflPct(1)).toBe("1.000");
    expect(formatNflPct(0)).toBe(".000");
    expect(formatWeekLabel("Week 12", "pt-BR")).toBe("Semana 12");
    expect(formatWeekLabel("Wild Card", "pt-BR")).toBe("Wild Card (Repescagem)");
    expect(formatWeekLabel("Conference Championships", "pt-BR")).toBe("Finais de Conferência");
    expect(formatWeekLabel("Week 12", "en-US")).toBe("Week 12");
    expect(formatStandingSummary("1st in AFC West", "pt-BR")).toBe("1º na AFC West");
    expect(formatOrdinalRank("3rd", "pt-BR")).toBe("3º");
    expect(translateStatLabel("netPassingYardsPerGame", "Net Passing Yards Per Game", "pt-BR")).toBe(
      "Jardas Aéreas / Jogo"
    );
    expect(formatCalendarDate("2026-02-08", "pt-BR")).toBe("08/02/2026");
  });

  it("hides team records in GameCard when spoilerFree is active", () => {
    usePreferencesStore.setState({ spoilerFree: true, revealedGameIds: [] });

    render(
      <MemoryRouter>
        <I18nextProvider i18n={i18n}>
          <GameCard
            game={{
              id: "401772001",
              season: 2026,
              season_type: 2,
              week: 12,
              date_utc: "2026-11-27T01:15Z",
              name: "Buffalo Bills at Kansas City Chiefs",
              short_name: "BUF @ KC",
              status_state: "post",
              status_detail: "Final",
              period: 4,
              clock: "0:00",
              venue: "Arrowhead Stadium",
              city: "Kansas City",
              away: {
                team_abbr: "BUF",
                team_name: "Buffalo Bills",
                short_name: "Bills",
                logo_url: "https://example.com/buf.png",
                home_away: "away",
                score: 24,
                record: "8-3",
                winner: false,
                primary_color: "#00338D",
              },
              home: {
                team_abbr: "KC",
                team_name: "Kansas City Chiefs",
                short_name: "Chiefs",
                logo_url: "https://example.com/kc.png",
                home_away: "home",
                score: 27,
                record: "9-2",
                winner: true,
                primary_color: "#E31837",
              },
              broadcasts: [],
            }}
          />
        </I18nextProvider>
      </MemoryRouter>
    );

    expect(screen.queryByText(/8-3/)).not.toBeInTheDocument();
    expect(screen.queryByText(/9-2/)).not.toBeInTheDocument();
  });
});
