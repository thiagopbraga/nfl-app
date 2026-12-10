import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsModal } from "../components/NotificationsModal";
import { BrazilSpotlightPage } from "../features/brazil/BrazilSpotlightPage";
import { PickemPage } from "../features/pickem/PickemPage";
import i18n from "../i18n";
import * as api from "../services/api";
import { useAuthStore } from "../store/useAuthStore";
import { usePreferencesStore } from "../store/usePreferencesStore";
import type { GameCard, ScoreboardResponse } from "../types/nfl";

const weeks = Array.from({ length: 18 }, (_, i) => ({ week: i + 1, label: `Week ${i + 1}` }));

function game(): GameCard {
  return {
    id: "g1",
    season: 2026,
    season_type: 2,
    week: 14,
    date_utc: "2026-12-13T18:00:00Z",
    name: "Buffalo Bills at Kansas City Chiefs",
    short_name: "BUF @ KC",
    status_state: "pre",
    status_detail: "Sun",
    period: null,
    clock: null,
    venue: null,
    city: null,
    broadcasts: [],
    away: {
      team_abbr: "BUF",
      team_name: "Buffalo Bills",
      short_name: "Bills",
      logo_url: "https://example.com/buf.png",
      home_away: "away",
      score: null,
      record: null,
      winner: false,
      primary_color: "#00338D",
    },
    home: {
      team_abbr: "KC",
      team_name: "Kansas City Chiefs",
      short_name: "Chiefs",
      logo_url: "https://example.com/kc.png",
      home_away: "home",
      score: null,
      record: null,
      winner: false,
      primary_color: "#E31837",
    },
  };
}

function scoreboard(): ScoreboardResponse {
  return {
    season: 2026,
    season_type: 2,
    week: 14,
    region: "BR",
    available_weeks: weeks,
    games: [game()],
  };
}

function renderWithProviders(ui: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>{ui}</MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>
  );
}

describe("Correções do tour mobile", () => {
  beforeEach(async () => {
    localStorage.clear();
    useAuthStore.setState({ token: null, user: null });
    usePreferencesStore.setState({
      region: "BR",
      picks: { g1: "KC" },
      favoriteTeam: null,
      spoilerFree: false,
      revealedGameIds: [],
      includeEnglishNews: true,
    });
    await i18n.changeLanguage("pt-BR");
    vi.spyOn(api, "fetchGames").mockResolvedValue(scoreboard());
    vi.spyOn(api, "fetchBrazilSpotlight").mockResolvedValue({
      players: [],
      international_highlights: [],
      international_games: [],
    });
    vi.spyOn(api, "fetchBroadcastOverrides").mockResolvedValue({ providers: [], overrides: [] });
    vi.spyOn(api, "fetchPushStatus").mockResolvedValue({
      scheduler_enabled: true,
      vapid_configured: false,
      subscriptions_count: 0,
      recent_alerts_count: 0,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("traduz as semanas do Pick'em e avisa ao copiar o resumo", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    renderWithProviders(<PickemPage />);

    expect(await screen.findByRole("option", { name: "Semana 14" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Week 14" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Copiar Resumo dos Palpites/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("Resumo dos palpites copiado.");
    expect(writeText).toHaveBeenCalled();
  });

  it("mostra erro quando a cópia do resumo falha", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderWithProviders(<PickemPage />);

    await user.click(await screen.findByRole("button", { name: /Copiar Resumo dos Palpites/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("Não foi possível copiar o resumo");
  });

  it("mantém o botão de highlights com a grafia Oficiais", async () => {
    await i18n.changeLanguage("pt-BR");
    const label = i18n.t("gameDetail.youtubeHighlightsBtn");
    expect(label).toBe("Ver Highlights Oficiais no YouTube (NFL)");
    expect(label).not.toMatch(/Oficias/);
  });

  it("esconde a curadoria de /brasil de quem não é admin", async () => {
    renderWithProviders(<BrazilSpotlightPage />);
    await waitFor(() => expect(api.fetchBrazilSpotlight).toHaveBeenCalled());
    expect(screen.queryByText("Curadoria Semanal: Onde Assistir (BR)")).not.toBeInTheDocument();
    expect(screen.queryByText(/Ajuste os canais brasileiros/)).not.toBeInTheDocument();
    expect(api.fetchBroadcastOverrides).not.toHaveBeenCalled();
  });

  it("esconde a curadoria de /brasil de usuário logado que não é admin", async () => {
    useAuthStore.setState({
      token: "token",
      user: {
        id: 2,
        email: "fan@example.com",
        display_name: "Torcedor",
        favorite_team: null,
        region: "BR",
        locale: "pt-BR",
        spoiler_free: false,
        is_admin: false,
      },
    });
    renderWithProviders(<BrazilSpotlightPage />);
    await waitFor(() => expect(api.fetchBrazilSpotlight).toHaveBeenCalled());
    expect(screen.queryByRole("heading", { name: /Curadoria Semanal/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Ajuste os canais brasileiros/)).not.toBeInTheDocument();
    expect(api.fetchBroadcastOverrides).not.toHaveBeenCalled();
    expect(api.fetchGames).not.toHaveBeenCalled();
  });

  it("mostra a curadoria de /brasil para admin", async () => {
    useAuthStore.setState({
      token: "token",
      user: {
        id: 1,
        email: "admin@example.com",
        display_name: "Admin",
        favorite_team: null,
        region: "BR",
        locale: "pt-BR",
        spoiler_free: false,
        is_admin: true,
      },
    });
    renderWithProviders(<BrazilSpotlightPage />);
    expect(await screen.findByText("Curadoria Semanal: Onde Assistir (BR)")).toBeInTheDocument();
  });

  it("troca o aviso técnico de VAPID por uma mensagem amigável", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    renderWithProviders(<NotificationsModal isOpen onClose={() => {}} />);

    expect(await screen.findByText("Os alertas funcionam com o app aberto.")).toBeInTheDocument();
    expect(screen.queryByText(/VAPID/i)).not.toBeInTheDocument();
    await waitFor(() =>
      expect(info.mock.calls.some((call) => String(call[0]).includes("VAPID"))).toBe(true)
    );
  });
});
