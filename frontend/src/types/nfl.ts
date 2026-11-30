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
  highlights: GameHighlight[];
  youtube_highlights_url: string | null;
}

export interface GameHighlight {
  id: string;
  title: string;
  thumbnail_url: string | null;
  video_url: string;
  duration: string | null;
  source: string;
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

export interface StandingsTeamEntry {
  abbr: string;
  name: string;
  logo_url: string;
  wins: number;
  losses: number;
  ties: number;
  win_pct: number;
  points_for: number;
  points_against: number;
  point_diff: number;
  streak: string | null;
  playoff_seed: number | null;
}

export interface StandingsDivision {
  conference: string;
  division: string;
  teams: StandingsTeamEntry[];
}

export interface StandingsResponse {
  season: number;
  divisions: StandingsDivision[];
}

export interface PlayoffSeedEntry {
  seed: number;
  abbr: string;
  name: string;
  logo_url: string;
  division: string;
  wins: number;
  losses: number;
  ties: number;
  win_pct: number;
  point_diff: number;
  is_division_leader: boolean;
}

export interface PlayoffMatchup {
  high_seed: PlayoffSeedEntry;
  low_seed: PlayoffSeedEntry;
}

export interface ConferencePlayoffPicture {
  conference: string;
  seeds: PlayoffSeedEntry[];
  in_the_hunt: PlayoffSeedEntry[];
  wildcard_matchups: PlayoffMatchup[];
}

export interface PlayoffPictureResponse {
  season: number;
  afc: ConferencePlayoffPicture;
  nfc: ConferencePlayoffPicture;
}

export interface HistoricalGameItem {
  game_id: string;
  season: number;
  game_type: string;
  week: number;
  gameday: string;
  away_team: string;
  home_team: string;
  away_score: number | null;
  home_score: number | null;
  stadium: string | null;
  overtime: boolean;
  winner: string | null;
}

export interface SuperBowlEntry {
  season: number;
  gameday: string;
  champion_abbr: string;
  champion_name: string;
  champion_logo: string;
  champion_score: number;
  runner_up_abbr: string;
  runner_up_name: string;
  runner_up_logo: string;
  runner_up_score: number;
  stadium: string | null;
}

export interface SeasonTeamRecord {
  abbr: string;
  name: string;
  logo_url: string;
  conference: string;
  division: string;
  wins: number;
  losses: number;
  ties: number;
  points_for: number;
  points_against: number;
}

export interface SeasonHistorySummary {
  season: number;
  super_bowl: SuperBowlEntry | null;
  playoff_games: HistoricalGameItem[];
  standings: SeasonTeamRecord[];
}

export interface HistorySeasonsResponse {
  seasons: SeasonHistorySummary[];
}

export interface HeadToHeadResponse {
  team_a: TeamMeta;
  team_b: TeamMeta;
  years: number;
  total_games: number;
  team_a_wins: number;
  team_b_wins: number;
  ties: number;
  team_a_avg_points: number;
  team_b_avg_points: number;
  playoff_games_count: number;
  games: HistoricalGameItem[];
}

export interface GlossaryEntry {
  id: string;
  term: string;
  category: string;
  definition: string;
  example: string;
}

export interface GlossaryResponse {
  items: GlossaryEntry[];
}

export interface PushVapidKeyResponse {
  configured: boolean;
  public_key: string | null;
}

export interface PushStatusResponse {
  scheduler_enabled: boolean;
  vapid_configured: boolean;
  subscriptions_count: number;
  recent_alerts_count: number;
}

export interface BroadcastProviderInfo {
  id: string;
  name: string;
  type: string;
}

export interface BroadcastOverrideItem {
  game_id: string;
  providers: string[];
  custom_note: string | null;
}

export interface BroadcastOverridesResponse {
  providers: BroadcastProviderInfo[];
  overrides: BroadcastOverrideItem[];
}

export interface BrazilianPlayerSpotlight {
  id: string;
  name: string;
  position: string;
  jersey: string;
  team_abbr: string;
  team_name: string;
  team_logo: string;
  team_record: string | null;
  birthplace: string;
  bio: string;
  milestones: string[];
  next_game: GameCard | null;
}

export interface InternationalGameSpotlight {
  id: string;
  title: string;
  location: string;
  description: string;
  tag: string;
}

export interface BrazilSpotlightResponse {
  players: BrazilianPlayerSpotlight[];
  international_highlights: InternationalGameSpotlight[];
  international_games: GameCard[];
}

export interface UserProfile {
  id: number;
  email: string;
  display_name: string;
  favorite_team: string | null;
  region: RegionCode;
  locale: string;
  spoiler_free: boolean;
  is_admin?: boolean;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface PickItem {
  game_id: string;
  season: number;
  week: number;
  picked_team: string;
}

export interface UserPicksResponse {
  picks: PickItem[];
}

export interface LeagueSummary {
  id: number;
  name: string;
  invite_code: string;
  owner_id: number;
  member_count: number;
}

export interface LeagueLeaderboardEntry {
  rank: number;
  user_id: number;
  display_name: string;
  favorite_team: string | null;
  correct: number;
  wrong: number;
  pending: number;
  accuracy: number;
}

export interface LeagueLeaderboardResponse {
  league: LeagueSummary;
  season: number;
  week: number | null;
  entries: LeagueLeaderboardEntry[];
}
