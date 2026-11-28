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


class GameDetailResponse(BaseModel):
    game: GameCard
    linescores: list[LinescorePeriod] = Field(default_factory=list)
    team_stats: list[TeamStatRow] = Field(default_factory=list)
    leaders: list[GameLeader] = Field(default_factory=list)
    scoring_plays: list[ScoringPlay] = Field(default_factory=list)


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
