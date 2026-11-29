"""Schemas Pydantic v2 para os contratos REST da API v1."""

from pydantic import BaseModel, Field


class BroadcastOption(BaseModel):
    id: str
    name: str
    type: str = "tv"
    url: str | None = None
    note: str | None = None
    region: str = "BR"


class TeamMeta(BaseModel):
    abbr: str
    espn_id: str
    name: str
    short_name: str
    city: str
    conference: str
    division: str
    primary_color: str
    secondary_color: str
    accent_color: str
    stadium: str
    logo_url: str
    record: str | None = None
    wins: int | None = None
    losses: int | None = None
    ties: int | None = None


class CompetitorInfo(BaseModel):
    team_abbr: str
    team_name: str
    short_name: str
    logo_url: str
    home_away: str
    score: int | None = None
    record: str | None = None
    winner: bool = False
    primary_color: str = "#1e293b"


class GameCard(BaseModel):
    id: str
    season: int
    season_type: int
    week: int
    date_utc: str
    name: str
    short_name: str
    status_state: str  # pre | in | post
    status_detail: str
    period: int | None = None
    clock: str | None = None
    venue: str | None = None
    city: str | None = None
    home: CompetitorInfo
    away: CompetitorInfo
    broadcasts: list[BroadcastOption] = Field(default_factory=list)


class WeekOption(BaseModel):
    week: int
    label: str


class ScoreboardResponse(BaseModel):
    season: int
    season_type: int
    week: int
    region: str
    available_weeks: list[WeekOption] = Field(default_factory=list)
    games: list[GameCard] = Field(default_factory=list)


class LinescorePeriod(BaseModel):
    period: int
    label: str
    away_score: int
    home_score: int


class TeamStatRow(BaseModel):
    key: str
    label: str
    away_value: str
    home_value: str


class GameLeader(BaseModel):
    category: str
    team_abbr: str
    player_name: str
    display_value: str


class ScoringPlay(BaseModel):
    period: int
    clock: str
    team_abbr: str
    team_logo: str | None = None
    play_type: str | None = None
    text: str
    away_score: int
    home_score: int


class GameHighlight(BaseModel):
    id: str
    title: str
    thumbnail_url: str | None = None
    video_url: str
    duration: str | None = None
    source: str = "ESPN"


class GameDetailResponse(BaseModel):
    game: GameCard
    linescores: list[LinescorePeriod] = Field(default_factory=list)
    team_stats: list[TeamStatRow] = Field(default_factory=list)
    leaders: list[GameLeader] = Field(default_factory=list)
    scoring_plays: list[ScoringPlay] = Field(default_factory=list)
    highlights: list[GameHighlight] = Field(default_factory=list)
    youtube_highlights_url: str | None = None


class TeamListResponse(BaseModel):
    teams: list[TeamMeta]


class TeamScheduleItem(BaseModel):
    game_id: str
    week: int
    season_type: int
    date_utc: str
    opponent_abbr: str
    opponent_name: str
    opponent_logo: str
    is_home: bool
    status_state: str
    status_detail: str
    team_score: int | None = None
    opponent_score: int | None = None
    result: str | None = None  # W | L | T


class RosterPlayer(BaseModel):
    id: str
    name: str
    jersey: str | None = None
    position: str
    unit: str  # offense | defense | special_teams
    age: int | None = None
    height: str | None = None
    weight: str | None = None
    experience: int | None = None
    status: str | None = None
    headshot_url: str | None = None


class InjuryEntry(BaseModel):
    player_name: str
    position: str
    status: str
    short_comment: str | None = None
    date: str | None = None


class TeamSeasonStat(BaseModel):
    key: str
    label: str
    value: str
    rank: str | None = None


class TeamDetailResponse(BaseModel):
    team: TeamMeta
    standing_summary: str | None = None
    schedule: list[TeamScheduleItem] = Field(default_factory=list)
    roster: list[RosterPlayer] = Field(default_factory=list)
    injuries: list[InjuryEntry] = Field(default_factory=list)
    stats: list[TeamSeasonStat] = Field(default_factory=list)


class StandingsTeamEntry(BaseModel):
    abbr: str
    name: str
    logo_url: str
    wins: int
    losses: int
    ties: int
    win_pct: float
    points_for: int = 0
    points_against: int = 0
    point_diff: int = 0
    streak: str | None = None
    playoff_seed: int | None = None


class StandingsDivision(BaseModel):
    conference: str
    division: str
    teams: list[StandingsTeamEntry]


class StandingsResponse(BaseModel):
    season: int
    divisions: list[StandingsDivision]


class NewsItem(BaseModel):
    id: str
    title: str
    description: str
    url: str
    image_url: str | None = None
    published_at: str
    source: str
    language: str = "en"
    team_abbrs: list[str] = Field(default_factory=list)


class NewsResponse(BaseModel):
    items: list[NewsItem]


class TranslateNewsRequest(BaseModel):
    article_id: str
    title: str
    description: str = ""
    url: str | None = None


class TranslateNewsResponse(BaseModel):
    article_id: str
    translated_title: str
    summary_pt: str
    key_points: list[str] = Field(default_factory=list)
    provider: str
    cached: bool = False


class PlayoffSeedEntry(BaseModel):
    seed: int
    abbr: str
    name: str
    logo_url: str
    division: str
    wins: int
    losses: int
    ties: int
    win_pct: float
    point_diff: int
    is_division_leader: bool = False


class PlayoffMatchup(BaseModel):
    high_seed: PlayoffSeedEntry
    low_seed: PlayoffSeedEntry


class ConferencePlayoffPicture(BaseModel):
    conference: str
    seeds: list[PlayoffSeedEntry]
    in_the_hunt: list[PlayoffSeedEntry]
    wildcard_matchups: list[PlayoffMatchup]


class PlayoffPictureResponse(BaseModel):
    season: int
    afc: ConferencePlayoffPicture
    nfc: ConferencePlayoffPicture


class HistoricalGameItem(BaseModel):
    game_id: str
    season: int
    game_type: str
    week: int
    gameday: str
    away_team: str
    home_team: str
    away_score: int | None = None
    home_score: int | None = None
    stadium: str | None = None
    overtime: bool = False
    winner: str | None = None


class SuperBowlEntry(BaseModel):
    season: int
    gameday: str
    champion_abbr: str
    champion_name: str
    champion_logo: str
    champion_score: int
    runner_up_abbr: str
    runner_up_name: str
    runner_up_logo: str
    runner_up_score: int
    stadium: str | None = None


class SeasonTeamRecord(BaseModel):
    abbr: str
    name: str
    logo_url: str
    conference: str
    division: str
    wins: int
    losses: int
    ties: int
    points_for: int
    points_against: int


class SeasonHistorySummary(BaseModel):
    season: int
    super_bowl: SuperBowlEntry | None = None
    playoff_games: list[HistoricalGameItem] = Field(default_factory=list)
    standings: list[SeasonTeamRecord] = Field(default_factory=list)


class HistorySeasonsResponse(BaseModel):
    seasons: list[SeasonHistorySummary]


class HeadToHeadResponse(BaseModel):
    team_a: TeamMeta
    team_b: TeamMeta
    years: int
    total_games: int
    team_a_wins: int
    team_b_wins: int
    ties: int
    team_a_avg_points: float
    team_b_avg_points: float
    playoff_games_count: int
    games: list[HistoricalGameItem] = Field(default_factory=list)


class GlossaryEntry(BaseModel):
    id: str
    term: str
    category: str
    definition: str
    example: str


class GlossaryResponse(BaseModel):
    items: list[GlossaryEntry]


class PushKeys(BaseModel):
    p256dh: str
    auth: str


class PushSubscribeRequest(BaseModel):
    endpoint: str
    keys: PushKeys
    favorite_team: str | None = None
    locale: str = "pt-BR"
    notify_kickoff: bool = True
    notify_news: bool = True
    notify_final: bool = True


class PushPreferencesRequest(BaseModel):
    endpoint: str
    favorite_team: str | None = None
    locale: str | None = None
    notify_kickoff: bool | None = None
    notify_news: bool | None = None
    notify_final: bool | None = None


class PushSubscriptionResponse(BaseModel):
    status: str
    endpoint: str
    favorite_team: str | None = None
    notify_kickoff: bool
    notify_news: bool
    notify_final: bool


class PushVapidKeyResponse(BaseModel):
    configured: bool
    public_key: str | None = None


class UserRegisterRequest(BaseModel):
    email: str = Field(min_length=4, max_length=255)
    display_name: str = Field(min_length=2, max_length=100)
    password: str = Field(min_length=6, max_length=128)
    favorite_team: str | None = None
    region: str = "BR"
    locale: str = "pt-BR"
    spoiler_free: bool = False


class UserLoginRequest(BaseModel):
    email: str
    password: str


class UserPreferencesUpdate(BaseModel):
    favorite_team: str | None = None
    region: str | None = None
    locale: str | None = None
    spoiler_free: bool | None = None


class UserProfileResponse(BaseModel):
    id: int
    email: str
    display_name: str
    favorite_team: str | None = None
    region: str
    locale: str
    spoiler_free: bool
    is_admin: bool = False


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfileResponse


class PickItem(BaseModel):
    game_id: str
    season: int
    week: int
    picked_team: str


class SavePicksRequest(BaseModel):
    picks: list[PickItem]


class UserPicksResponse(BaseModel):
    picks: list[PickItem]


class CreateLeagueRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)


class JoinLeagueRequest(BaseModel):
    invite_code: str = Field(min_length=4, max_length=12)


class LeagueSummary(BaseModel):
    id: int
    name: str
    invite_code: str
    owner_id: int
    member_count: int


class LeagueLeaderboardEntry(BaseModel):
    rank: int
    user_id: int
    display_name: str
    favorite_team: str | None = None
    correct: int
    wrong: int
    pending: int
    accuracy: float


class LeagueLeaderboardResponse(BaseModel):
    league: LeagueSummary
    season: int
    week: int | None = None
    entries: list[LeagueLeaderboardEntry]


class BroadcastOverrideRequest(BaseModel):
    providers: list[str]
    custom_note: str | None = None


class BroadcastOverrideItem(BaseModel):
    game_id: str
    providers: list[str]
    custom_note: str | None = None


class BroadcastProviderInfo(BaseModel):
    id: str
    name: str
    type: str


class BroadcastOverridesResponse(BaseModel):
    providers: list[BroadcastProviderInfo]
    overrides: list[BroadcastOverrideItem]


class BrazilianPlayerSpotlight(BaseModel):
    id: str
    name: str
    position: str
    jersey: str
    team_abbr: str
    team_name: str
    team_logo: str
    team_record: str | None = None
    birthplace: str
    bio: str
    milestones: list[str]
    next_game: GameCard | None = None


class InternationalGameSpotlight(BaseModel):
    id: str
    title: str
    location: str
    description: str
    tag: str


class BrazilSpotlightResponse(BaseModel):
    players: list[BrazilianPlayerSpotlight]
    international_highlights: list[InternationalGameSpotlight]
    international_games: list[GameCard] = Field(default_factory=list)
