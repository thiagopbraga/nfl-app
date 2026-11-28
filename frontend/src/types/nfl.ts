export type RegionCode = "BR" | "US";
export type LanguageCode = "pt-BR" | "en-US";

export interface BroadcastOption {
  id: string;
  name: string;
  type: string;
  url: string | null;
  note: string | null;
  region: string;
}

export interface TeamMeta {
  abbr: string;
  espn_id: string;
  name: string;
  short_name: string;
  city: string;
  conference: string;
  division: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  stadium: string;
  logo_url: string;
  record: string | null;
  wins: number | null;
  losses: number | null;
  ties: number | null;
}

export interface CompetitorInfo {
  team_abbr: string;
  team_name: string;
  short_name: string;
  logo_url: string;
  home_away: string;
  score: number | null;
  record: string | null;
  winner: boolean;
  primary_color: string;
}

export interface GameCard {
  id: string;
  season: number;
  season_type: number;
  week: number;
  date_utc: string;
  name: string;
  short_name: string;
  status_state: "pre" | "in" | "post" | string;
  status_detail: string;
  period: number | null;
  clock: string | null;
  venue: string | null;
  city: string | null;
  home: CompetitorInfo;
  away: CompetitorInfo;
  broadcasts: BroadcastOption[];
}

export interface WeekOption {
  week: number;
  label: string;
}

export interface ScoreboardResponse {
  season: number;
  season_type: number;
  week: number;
  region: string;
  available_weeks: WeekOption[];
  games: GameCard[];
}

export interface LinescorePeriod {
  period: number;
  label: string;
  away_score: number;
  home_score: number;
}

export interface TeamStatRow {
  key: string;
  label: string;
  away_value: string;
  home_value: string;
}

export interface GameLeader {
  category: string;
  team_abbr: string;
  player_name: string;
  display_value: string;
}

export interface ScoringPlay {
  period: number;
  clock: string;
  team_abbr: string;
  team_logo: string | null;
  play_type: string | null;
  text: string;
  away_score: number;
  home_score: number;
}

export interface GameDetailResponse {
  game: GameCard;
  linescores: LinescorePeriod[];
  team_stats: TeamStatRow[];
  leaders: GameLeader[];
  scoring_plays: ScoringPlay[];
}

export interface TeamListResponse {
  teams: TeamMeta[];
}

export interface TeamScheduleItem {
  game_id: string;
  week: number;
  season_type: number;
  date_utc: string;
  opponent_abbr: string;
  opponent_name: string;
  opponent_logo: string;
  is_home: boolean;
  status_state: string;
  status_detail: string;
  team_score: number | null;
  opponent_score: number | null;
  result: string | null;
}

export interface RosterPlayer {
  id: string;
  name: string;
  jersey: string | null;
  position: string;
  unit: "offense" | "defense" | "special_teams" | string;
  age: number | null;
  height: string | null;
  weight: string | null;
  experience: number | null;
  status: string | null;
  headshot_url: string | null;
}

export interface InjuryEntry {
  player_name: string;
  position: string;
  status: string;
  short_comment: string | null;
  date: string | null;
}

export interface TeamSeasonStat {
  key: string;
  label: string;
  value: string;
  rank: string | null;
}

export interface TeamDetailResponse {
  team: TeamMeta;
  standing_summary: string | null;
  schedule: TeamScheduleItem[];
  roster: RosterPlayer[];
  injuries: InjuryEntry[];
  stats: TeamSeasonStat[];
}

export interface NewsItem {
  id: string;
  title: string;
  description: string;
  url: string;
  image_url: string | null;
  published_at: string;
  source: string;
  language: "pt" | "en" | string;
  team_abbrs: string[];
}

export interface NewsResponse {
  items: NewsItem[];
}

export interface TranslateNewsRequest {
  article_id: string;
  title: string;
  description: string;
  url?: string;
}

export interface TranslateNewsResponse {
  article_id: string;
  translated_title: string;
  summary_pt: string;
  key_points: string[];
  provider: string;
  cached: boolean;
}
