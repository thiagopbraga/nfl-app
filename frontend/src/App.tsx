import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { TeamThemeProvider } from "./components/TeamThemeProvider";
import { BrazilSpotlightPage } from "./features/brazil/BrazilSpotlightPage";
import { GameDetailPage } from "./features/games/GameDetailPage";
import { GamesPage } from "./features/games/GamesPage";
import { GlossaryPage } from "./features/glossary/GlossaryPage";
import { HistoryPage } from "./features/history/HistoryPage";
import { HomePage } from "./features/home/HomePage";
import { NewsPage } from "./features/news/NewsPage";
import { PickemPage } from "./features/pickem/PickemPage";
import { PlayoffsPage } from "./features/playoffs/PlayoffsPage";
import { TeamDetailPage } from "./features/teams/TeamDetailPage";
import { TeamsPage } from "./features/teams/TeamsPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TeamThemeProvider>
        <BrowserRouter>
          <Layout>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/games" element={<GamesPage />} />
              <Route path="/games/:gameId" element={<GameDetailPage />} />
              <Route path="/teams" element={<TeamsPage />} />
              <Route path="/teams/:abbr" element={<TeamDetailPage />} />
              <Route path="/playoffs" element={<PlayoffsPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/news" element={<NewsPage />} />
              <Route path="/pickem" element={<PickemPage />} />
              <Route path="/glossary" element={<GlossaryPage />} />
              <Route path="/brasil" element={<BrazilSpotlightPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Layout>
        </BrowserRouter>
      </TeamThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
