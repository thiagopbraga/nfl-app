import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GamesPage } from "../features/games/GamesPage";
import i18n from "../i18n";
import * as api from "../services/api";
import { usePreferencesStore } from "../store/usePreferencesStore";
import type { ScoreboardResponse } from "../types/nfl";

const weeks = Array.from({ length: 18 }, (_, i) => ({ week: i + 1, label: `Week ${i + 1}` }));

function scoreboard(week: number, season = 2026): ScoreboardResponse {
  return { season, season_type: 2, week, region: "BR", available_weeks: weeks, games: [] };
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <GamesPage />
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>
  );
}

describe("Seletor de semana da Central de Jogos", () => {
  beforeEach(async () => {
    localStorage.clear();
    usePreferencesStore.setState({ region: "BR" });
    await i18n.changeLanguage("pt-BR");
    vi.spyOn(api, "fetchGames").mockImplementation(async (params) =>
      scoreboard(params.week ?? 13, params.season ?? 2026)
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("destaca a semana atual da ESPN na lista", async () => {
    const user = userEvent.setup();
    renderPage();

    const button = await screen.findByRole("button", { name: /Semana 13/ });
    await waitFor(() => expect(button).toHaveTextContent("Atual"));

    await user.click(button);
    const current = screen.getByRole("option", { name: /Semana 13/ });
    expect(current).toHaveAttribute("aria-current", "date");
    expect(current).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("option", { name: /Semana 12/ })).not.toHaveAttribute("aria-current");
  });

  it("mantém o destaque ao escolher outra semana", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: /Semana 13/ }));
    await user.click(screen.getByRole("option", { name: /Semana 10/ }));

    const button = await screen.findByRole("button", { name: /Semana 10/ });
    expect(button).not.toHaveTextContent("Atual");

    await user.click(button);
    expect(screen.getByRole("option", { name: /Semana 10/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("option", { name: /Semana 13/ })).toHaveAttribute("aria-current", "date");
  });

  it("não mostra Semana 1 enquanto a semana atual ainda não chegou", async () => {
    let resolveFetch: (value: ScoreboardResponse) => void = () => {};
    vi.mocked(api.fetchGames).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );
    renderPage();

    expect(screen.queryByRole("button", { name: /Semana/ })).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: /Carregando/ })).toBeInTheDocument();

    resolveFetch(scoreboard(14));
    expect(await screen.findByRole("button", { name: /Semana 14/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Semana 1\b/ })).not.toBeInTheDocument();
  });

  it("navega pelo teclado e fecha com Escape", async () => {
    const user = userEvent.setup();
    renderPage();

    const button = await screen.findByRole("button", { name: /Semana 13/ });
    button.focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(await screen.findByRole("button", { name: /Semana 14/ })).toBeInTheDocument();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
