"""Cliente assíncrono para os endpoints públicos da ESPN NFL com cache TTL e fallback."""

from collections import OrderedDict
from datetime import datetime, timezone
from functools import lru_cache
import html
import json
import logging
from pathlib import Path
import re
import time
from typing import Any
from urllib.parse import quote_plus, urlsplit

import httpx

from app.core.cache import cache_store
from app.core.config import get_settings
from app.schemas.nfl import (
    CompetitorInfo,
    GameCard,
    GameDetailResponse,
    GameHighlight,
    GameLeader,
    InjuryEntry,
    LinescorePeriod,
    NewsItem,
    NewsResponse,
    RosterPlayer,
    ScoreboardResponse,
    ScoringPlay,
    StandingsDivision,
    StandingsResponse,
    StandingsTeamEntry,
    TeamDetailResponse,
    TeamListResponse,
    TeamMeta,
    TeamScheduleItem,
    TeamSeasonStat,
    TeamStatRow,
    WeekOption,
)
from app.services.broadcast_service import resolve_broadcasts
from app.services.rss_service import browser_safe_image_url, enrich_missing_news_images, fetch_rss_news

logger = logging.getLogger(__name__)

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
SITE_API_BASE = "https://site.web.api.espn.com/apis/site/v2/sports/football/nfl"
STANDINGS_API_URL = "https://site.web.api.espn.com/apis/v2/sports/football/nfl/standings"

ABBR_ALIASES: dict[str, str] = {
    "WAS": "WSH",
    "LA": "LAR",
}

DEFENSE_POSITIONS = {
    "DE", "DT", "NT", "DL", "LB", "ILB", "OLB", "MLB", "CB", "S", "FS", "SS", "DB", "EDGE",
}
SPECIAL_TEAMS_POSITIONS = {"K", "PK", "P", "LS", "KR", "PR"}
VENUE_ALIASES: dict[str, str] = {
    "Reliant Stadium": "NRG Stadium",
}


def _normalize_utc_iso(raw: str | None) -> str:
    if not raw:
        return ""
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except ValueError:
        return str(raw)

STAT_LABEL_MAP: dict[str, tuple[str, str]] = {
    "totalYards": ("Jardas Totais", "Total Yards"),
    "netPassingYards": ("Jardas Aéreas", "Passing Yards"),
    "rushingYards": ("Jardas Terrestres", "Rushing Yards"),
    "firstDowns": ("First Downs", "First Downs"),
    "thirdDownEff": ("3ª Descida", "3rd Down Eff."),
    "fourthDownEff": ("4ª Descida", "4th Down Eff."),
    "turnovers": ("Turnovers", "Turnovers"),
    "totalPenaltiesYards": ("Faltas (Jardas)", "Penalties (Yards)"),
    "possessionTime": ("Tempo de Posse", "Possession Time"),
    "sacks": ("Sacks Sofridos", "Sacks Allowed"),
}


def normalize_abbr(abbr: str | None) -> str:
    if not abbr:
        return "NFL"
    upper = abbr.strip().upper()
    return ABBR_ALIASES.get(upper, upper)


_STORY_ID_RE = re.compile(r"/id/(\d+)")


def _story_id(url: str) -> str | None:
    match = _STORY_ID_RE.search(url or "")
    return match.group(1) if match else None


def balance_parentheses(text: str) -> str:
    """Fecha parênteses que a tradução PT da ESPN deixa abertos no texto da jogada."""
    if not text:
        return text
    trimmed = text.rstrip()
    missing = trimmed.count("(") - trimmed.count(")")
    if missing > 0:
        return trimmed + (")" * missing)
    return trimmed


@lru_cache
def _normalize_status_detail(status_state: str, raw_detail: str, lang: str) -> str:
    detail = raw_detail.strip()
    if status_state != "post":
        return detail or "Scheduled"
    is_pt = lang.lower().startswith("pt")
    ot_match = re.search(r"/\s*(\d*)\s*(?:OT|TE)\b", detail, re.IGNORECASE)
    if ot_match:
        count = ot_match.group(1) or ""
        return f"FIM/{count}TE" if is_pt else f"Final/{count}OT"
    return "FIM" if is_pt else "Final"


def _is_nfl_article(art: dict[str, Any], web_url: str) -> bool:
    categories = art.get("categories") or []
    nfl_team_ids = teams_by_id()
    lower_url = web_url.lower()
    is_nfl_url = "/nfl/" in lower_url or "/futebol-americano/" in lower_url

    if any(seg in lower_url for seg in ("/futebol/", "/premier-league/", "/nba/", "/f1/")):
        return False

    if categories:
        has_nfl_cat = False
        has_non_nfl_sport = False
        for cat in categories:
            sport_id = cat.get("sportId")
            league_id = cat.get("leagueId")
            desc = str(cat.get("description") or "").strip().lower()
            is_cat_nfl = (
                sport_id in (28, "28", 20, "20")
                or league_id in (28, "28")
                or desc in ("nfl", "futebol americano")
                or (
                    cat.get("type") == "team"
                    and sport_id in (None, 28, "28")
                    and str(cat.get("teamId") or ((cat.get("team") or {}).get("id") or "")) in nfl_team_ids
                )
            )
            if is_cat_nfl:
                has_nfl_cat = True
            elif sport_id not in (None, 28, "28", 20, "20"):
                has_non_nfl_sport = True

        if not has_nfl_cat:
            return False
        if has_non_nfl_sport and not is_nfl_url:
            first_sport = categories[0].get("sportId")
            text_blob = f"{art.get('headline') or ''} {art.get('description') or ''}".lower()
            has_nfl_text = any(
                kw in text_blob
                for kw in ("nfl", "super bowl", "touchdown", "quarterback", "futebol americano")
            ) or any(
                t.short_name.lower() in text_blob or t.name.lower() in text_blob
                for t in load_teams_meta()
            )
            if first_sport not in (28, "28", 20, "20") and not has_nfl_text:
                return False
        return True

    return True


def load_teams_meta() -> list[TeamMeta]:
    path = DATA_DIR / "teams_meta.json"
    with path.open("r", encoding="utf-8") as fh:
        raw = json.load(fh)
    return [TeamMeta(**item) for item in raw]


@lru_cache
def teams_by_abbr() -> dict[str, TeamMeta]:
    return {t.abbr: t for t in load_teams_meta()}


@lru_cache
def teams_by_id() -> dict[str, TeamMeta]:
    return {t.espn_id: t for t in load_teams_meta()}


ESPN_HOST_FALLBACKS: dict[str, str] = {
    "site.web.api.espn.com": "site.api.espn.com",
    "site.api.espn.com": "site.web.api.espn.com",
}
ESPN_BROWSER_HEADERS: dict[str, str] = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
    "Origin": "https://www.espn.com.br",
    "Referer": "https://www.espn.com.br/",
}
RETRYABLE_STATUS = {403, 429, 500, 502, 503, 504}
STALE_MAX_ENTRIES = 512
STALE_MAX_AGE_SECONDS = 24 * 60 * 60
UPSTREAM_COOLDOWN_SECONDS = 30.0

# Última resposta válida por consulta, além do TTL fresco, por até 24 h.
_STALE_RESPONSES: OrderedDict[str, tuple[float, dict[str, Any]]] = OrderedDict()
_cooldown_until = 0.0


def _stale_key(url: str, params: dict[str, Any] | None) -> str:
    items = sorted((k, str(v)) for k, v in (params or {}).items())
    return f"{url}?{items}"


def _build_attempts(
    url: str, params: dict[str, Any] | None
) -> list[tuple[str, dict[str, Any] | None]]:
    """Host pedido e, se houver espelho, uma repetição no outro host com o mesmo path e params."""
    attempts = [(url, params)]
    host = urlsplit(url).hostname or ""
    alt_host = ESPN_HOST_FALLBACKS.get(host)
    if alt_host:
        attempts.append((url.replace(f"//{host}/", f"//{alt_host}/", 1), params))
    return attempts


def _stale_clock() -> float:
    return time.monotonic()


def _remember_stale(key: str, data: dict[str, Any]) -> None:
    _STALE_RESPONSES[key] = (_stale_clock(), data)
    _STALE_RESPONSES.move_to_end(key)
    while len(_STALE_RESPONSES) > STALE_MAX_ENTRIES:
        _STALE_RESPONSES.popitem(last=False)


def _lookup_stale(key: str) -> dict[str, Any] | None:
    entry = _STALE_RESPONSES.get(key)
    if entry is None:
        return None
    stored_at, data = entry
    if _stale_clock() - stored_at > STALE_MAX_AGE_SECONDS:
        del _STALE_RESPONSES[key]
        return None
    _STALE_RESPONSES.move_to_end(key)
    return data


def _upstream_in_cooldown() -> bool:
    return time.monotonic() < _cooldown_until


def _start_cooldown() -> None:
    global _cooldown_until
    _cooldown_until = time.monotonic() + UPSTREAM_COOLDOWN_SECONDS


def _clear_cooldown() -> None:
    global _cooldown_until
    _cooldown_until = 0.0


def reset_upstream_state() -> None:
    """Limpa o cache stale e o cooldown (usado em testes)."""
    _STALE_RESPONSES.clear()
    _clear_cooldown()


class ESPNClient:
    """Cliente HTTP assíncrono para consultar e normalizar dados públicos da ESPN."""

    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self._settings = get_settings()
        self._transport = transport

    async def _get_json(self, url: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        """Busca JSON da ESPN no host principal e, se falhar, uma vez no outro host.

        ``site.api.espn.com`` (Akamai) responde 403 para o IP da VPS. O host principal é
        ``site.web.api.espn.com``. Em 403, 429, 5xx ou erro de rede, a mesma URL (path e
        query) é repetida uma vez no host espelho. Se os dois falharem, devolvemos a última
        resposta boa da mesma consulta, por até 24 h. Sem esse cache, a exceção segue
        para o endpoint, que responde 502.
        """
        stale_key = _stale_key(url, params)
        attempts = _build_attempts(url, params)

        if _upstream_in_cooldown():
            stale = _lookup_stale(stale_key)
            if stale is not None:
                return stale

        last_exc: httpx.HTTPError | None = None
        async with httpx.AsyncClient(
            timeout=self._settings.espn_timeout_seconds,
            headers=ESPN_BROWSER_HEADERS,
            transport=self._transport,
            follow_redirects=True,
        ) as client:
            for attempt_url, attempt_params in attempts:
                try:
                    response = await client.get(attempt_url, params=attempt_params)
                    response.raise_for_status()
                    data = response.json()
                except httpx.HTTPStatusError as exc:
                    last_exc = exc
                    status = exc.response.status_code
                    logger.warning("ESPN %s em %s", status, exc.request.url)
                    # 404/400 não são bloqueio: hosts alternativos não vão ajudar.
                    if status not in RETRYABLE_STATUS:
                        break
                    continue
                except httpx.HTTPError as exc:
                    last_exc = exc
                    logger.warning("ESPN indisponível em %s: %s", attempt_url, exc)
                    continue
                except ValueError as exc:
                    last_exc = httpx.DecodingError(str(exc))
                    logger.warning("ESPN devolveu JSON inválido em %s", attempt_url)
                    continue

                _remember_stale(stale_key, data)
                _clear_cooldown()
                return data

        _start_cooldown()
        stale = _lookup_stale(stale_key)
        if stale is not None:
            logger.warning("ESPN falhou para %s; servindo último cache válido", url)
            return stale
        assert last_exc is not None
        raise last_exc

    def _build_competitor(self, comp_data: dict[str, Any]) -> CompetitorInfo:
        team_raw = comp_data.get("team") or {}
        abbr = normalize_abbr(team_raw.get("abbreviation"))
        meta = teams_by_abbr().get(abbr) or teams_by_id().get(str(team_raw.get("id", "")))

        records = comp_data.get("records") or comp_data.get("record") or []
        record_str = None
        if isinstance(records, list) and records:
            record_str = records[0].get("summary") or records[0].get("displayValue")

        raw_score = comp_data.get("score")
        score: int | None = None
        if raw_score is not None and str(raw_score).strip() != "":
            try:
                score = int(float(raw_score))
            except ValueError:
                score = None

        logos = team_raw.get("logos") or []
        logo_url = (
            (meta.logo_url if meta else None)
            or team_raw.get("logo")
            or (logos[0].get("href") if logos else None)
            or f"https://a.espncdn.com/i/teamlogos/nfl/500/{abbr.lower()}.png"
        )

        return CompetitorInfo(
            team_abbr=abbr,
            team_name=(meta.name if meta else team_raw.get("displayName") or abbr),
            short_name=(meta.short_name if meta else team_raw.get("shortDisplayName") or abbr),
            logo_url=logo_url,
            home_away=comp_data.get("homeAway", "away"),
            score=score,
            record=record_str,
            winner=bool(comp_data.get("winner", False)),
            primary_color=(meta.primary_color if meta else f"#{team_raw.get('color', '1e293b')}"),
        )

    def _parse_game_card(
        self,
        event: dict[str, Any],
        region: str,
        lang: str,
        default_season: int,
        default_season_type: int,
        default_week: int,
        db_overrides: dict[str, tuple[list[str], str | None]] | None = None,
    ) -> GameCard:
        competitions = event.get("competitions") or [{}]
        comp = competitions[0]
        competitors = comp.get("competitors") or []

        home_raw = next((c for c in competitors if c.get("homeAway") == "home"), competitors[0] if competitors else {})
        away_raw = next((c for c in competitors if c.get("homeAway") == "away"), competitors[-1] if len(competitors) > 1 else {})

        status_obj = comp.get("status") or event.get("status") or {}
        status_type = status_obj.get("type") or {}
        status_state = status_type.get("state", "pre")
        raw_detail = str(status_type.get("shortDetail") or status_type.get("description") or "Scheduled")
        status_detail = _normalize_status_detail(status_state, raw_detail, lang)

        venue = comp.get("venue") or {}
        address = venue.get("address") or {}
        raw_venue_name = venue.get("fullName")
        venue_name = VENUE_ALIASES.get(raw_venue_name, raw_venue_name) if raw_venue_name else None

        season_info = event.get("season") or {}
        week_info = event.get("week") or {}

        return GameCard(
            id=str(event.get("id", "")),
            season=int(season_info.get("year") or default_season),
            season_type=int(season_info.get("type") or default_season_type),
            week=int(week_info.get("number") or default_week),
            date_utc=str(event.get("date") or comp.get("date") or ""),
            name=str(event.get("name") or ""),
            short_name=str(event.get("shortName") or ""),
            status_state=status_state,
            status_detail=status_detail,
            period=status_obj.get("period"),
            clock=status_obj.get("displayClock"),
            venue=venue_name,
            city=address.get("city"),
            home=self._build_competitor(home_raw),
            away=self._build_competitor(away_raw),
            broadcasts=resolve_broadcasts(event, region=region, lang=lang, db_overrides=db_overrides),
        )

    def _extract_available_weeks(self, raw: dict[str, Any], season_type: int) -> list[WeekOption]:
        leagues = raw.get("leagues") or []
        if leagues:
            for cal in leagues[0].get("calendar") or []:
                if str(cal.get("value")) == str(season_type):
                    entries = cal.get("entries") or []
                    weeks = [
                        WeekOption(week=int(e["value"]), label=str(e.get("label") or f"Week {e['value']}"))
                        for e in entries
                        if str(e.get("value", "")).isdigit()
                        and not (season_type == 3 and "pro bowl" in str(e.get("label") or "").lower())
                    ]
                    if weeks:
                        return weeks
        if season_type == 1:
            return [WeekOption(week=i, label=f"Preseason Week {i}") for i in range(1, 5)]
        if season_type == 3:
            labels = {1: "Wild Card", 2: "Divisional", 3: "Conference", 5: "Super Bowl"}
            return [WeekOption(week=i, label=labels[i]) for i in (1, 2, 3, 5)]
        return [WeekOption(week=i, label=f"Week {i}") for i in range(1, 19)]

    async def get_scoreboard(
        self,
        season: int | None = None,
        season_type: int | None = None,
        week: int | None = None,
        region: str = "BR",
        lang: str = "pt-BR",
        team: str | None = None,
        db_overrides: dict[str, tuple[list[str], str | None]] | None = None,
    ) -> ScoreboardResponse:
        is_pt = lang.lower().startswith("pt")
        cache_key = f"{season}:{season_type}:{week}:{region}:{lang}"
        cached = cache_store.get("live" if week is None and season is None else "scoreboard", cache_key)

        if cached is None:
            params: dict[str, Any] = {}
            if is_pt:
                params["lang"] = "pt"
                params["region"] = "br"
            if season is not None:
                params["dates"] = str(season)
            if season_type is not None:
                params["seasontype"] = str(season_type)
            if week is not None:
                params["week"] = str(week)

            raw = await self._get_json(f"{SITE_API_BASE}/scoreboard", params=params)
            season_obj = raw.get("season") or {}
            week_obj = raw.get("week") or {}
            resolved_season = int(season or season_obj.get("year") or 2026)
            resolved_type = int(season_type or season_obj.get("type") or 2)
            resolved_week = int(week or week_obj.get("number") or 1)

            games = [
                self._parse_game_card(
                    event=ev,
                    region=region,
                    lang=lang,
                    default_season=resolved_season,
                    default_season_type=resolved_type,
                    default_week=resolved_week,
                    db_overrides=db_overrides,
                )
                for ev in (raw.get("events") or [])
            ]

            has_live = any(g.status_state == "in" for g in games)
            result = ScoreboardResponse(
                season=resolved_season,
                season_type=resolved_type,
                week=resolved_week,
                region=region.upper(),
                available_weeks=self._extract_available_weeks(raw, resolved_type),
                games=games,
            )
            cache_store.set("live" if has_live else "scoreboard", cache_key, result)
        else:
            result = cached

        if team:
            target = normalize_abbr(team)
            filtered = [g for g in result.games if g.home.team_abbr == target or g.away.team_abbr == target]
            return result.model_copy(update={"games": filtered})

        return result

    async def get_game_summary(
        self,
        game_id: str,
        region: str = "BR",
        lang: str = "pt-BR",
        db_overrides: dict[str, tuple[list[str], str | None]] | None = None,
    ) -> GameDetailResponse:
        is_pt = lang.lower().startswith("pt")
        cache_key = f"{game_id}:{region}:{lang}"
        cached = cache_store.get("live", cache_key)
        if cached is not None:
            return cached

        params: dict[str, Any] = {"event": game_id}
        if is_pt:
            params["lang"] = "pt"
            params["region"] = "br"

        raw = await self._get_json(f"{SITE_API_BASE}/summary", params=params)
        header = raw.get("header") or {}
        competitions = header.get("competitions") or [{}]
        comp = competitions[0]

        if not comp.get("venue") and (raw.get("gameInfo") or {}).get("venue"):
            comp["venue"] = raw["gameInfo"]["venue"]

        synthetic_event = {
            "id": header.get("id") or game_id,
            "date": comp.get("date") or "",
            "name": " vs ".join(
                ((c.get("team") or {}).get("displayName") or "") for c in (comp.get("competitors") or [])
            ),
            "shortName": " @ ".join(
                ((c.get("team") or {}).get("abbreviation") or "") for c in reversed(comp.get("competitors") or [])
            ),
            "season": header.get("season") or {},
            "week": {"number": header.get("week") or 1},
            "competitions": [comp],
        }
        game_card = self._parse_game_card(
            event=synthetic_event,
            region=region,
            lang=lang,
            default_season=int((header.get("season") or {}).get("year") or 2026),
            default_season_type=int((header.get("season") or {}).get("type") or 2),
            default_week=int(header.get("week") or 1),
            db_overrides=db_overrides,
        )

        # Linescores
        competitors = comp.get("competitors") or []
        home_raw = next((c for c in competitors if c.get("homeAway") == "home"), {})
        away_raw = next((c for c in competitors if c.get("homeAway") == "away"), {})
        home_ls = home_raw.get("linescores") or []
        away_ls = away_raw.get("linescores") or []
        max_periods = max(len(home_ls), len(away_ls))
        linescores: list[LinescorePeriod] = []
        for idx in range(max_periods):
            period_num = idx + 1
            label = f"Q{period_num}" if period_num <= 4 else f"OT{period_num - 4 if period_num > 5 else ''}"
            away_val = int(float(away_ls[idx].get("displayValue", 0))) if idx < len(away_ls) else 0
            home_val = int(float(home_ls[idx].get("displayValue", 0))) if idx < len(home_ls) else 0
            linescores.append(LinescorePeriod(period=period_num, label=label, away_score=away_val, home_score=home_val))

        # Boxscore team stats
        team_stats: list[TeamStatRow] = []
        box_teams = (raw.get("boxscore") or {}).get("teams") or []
        if len(box_teams) >= 2:
            stats_by_side: dict[str, dict[str, str]] = {"away": {}, "home": {}}
            for bt in box_teams:
                side = bt.get("homeAway") or (
                    "home" if normalize_abbr((bt.get("team") or {}).get("abbreviation")) == game_card.home.team_abbr else "away"
                )
                for st in bt.get("statistics") or []:
                    name = st.get("name")
                    if name:
                        stats_by_side[side][name] = str(st.get("displayValue") or "0")

            for key, (label_pt, label_en) in STAT_LABEL_MAP.items():
                if key in stats_by_side["away"] or key in stats_by_side["home"]:
                    team_stats.append(
                        TeamStatRow(
                            key=key,
                            label=label_pt if is_pt else label_en,
                            away_value=stats_by_side["away"].get(key, "0"),
                            home_value=stats_by_side["home"].get(key, "0"),
                        )
                    )

        # Leaders
        leaders: list[GameLeader] = []
        for team_block in raw.get("leaders") or []:
            t_abbr = normalize_abbr((team_block.get("team") or {}).get("abbreviation"))
            for cat in team_block.get("leaders") or []:
                cat_label = str(cat.get("displayName") or cat.get("name") or "")
                top = (cat.get("leaders") or [None])[0]
                if not top:
                    continue
                athlete = top.get("athlete") or {}
                leaders.append(
                    GameLeader(
                        category=cat_label,
                        team_abbr=t_abbr,
                        player_name=str(athlete.get("displayName") or ""),
                        display_value=str(top.get("displayValue") or ""),
                    )
                )

        # Scoring plays
        scoring_plays: list[ScoringPlay] = []
        for sp in raw.get("scoringPlays") or []:
            sp_team = sp.get("team") or {}
            sp_abbr = normalize_abbr(sp_team.get("abbreviation"))
            meta = teams_by_abbr().get(sp_abbr)
            scoring_plays.append(
                ScoringPlay(
                    period=int((sp.get("period") or {}).get("number") or 1),
                    clock=str((sp.get("clock") or {}).get("displayValue") or ""),
                    team_abbr=sp_abbr,
                    team_logo=meta.logo_url if meta else sp_team.get("logo"),
                    play_type=(sp.get("type") or {}).get("text"),
                    text=balance_parentheses(str(sp.get("text") or "")),
                    away_score=int(sp.get("awayScore") or 0),
                    home_score=int(sp.get("homeScore") or 0),
                )
            )

        # Highlights / Videos
        highlights: list[GameHighlight] = []
        for idx, vid in enumerate(raw.get("videos") or []):
            links = vid.get("links") or {}
            video_url = (
                ((links.get("web") or {}).get("href"))
                or ((links.get("source") or {}).get("href"))
                or ((links.get("mobile") or {}).get("href"))
            )
            if not video_url:
                continue
            dur_val = vid.get("duration")
            dur_str = None
            if isinstance(dur_val, (int, float)) and dur_val > 0:
                mins, secs = divmod(int(dur_val), 60)
                dur_str = f"{mins}:{secs:02d}"
            highlights.append(
                GameHighlight(
                    id=str(vid.get("id") or f"vid-{idx}"),
                    title=str(vid.get("headline") or vid.get("title") or "Highlight"),
                    thumbnail_url=vid.get("thumbnail"),
                    video_url=str(video_url),
                    duration=dur_str,
                    source="ESPN",
                )
            )

        youtube_highlights_url: str | None = None
        if game_card.status_state in ("in", "post"):
            q = quote_plus(
                f"NFL {game_card.away.team_name} vs {game_card.home.team_name} Week {game_card.week} {game_card.season} Highlights"
            )
            youtube_highlights_url = f"https://www.youtube.com/results?search_query={q}"

        detail = GameDetailResponse(
            game=game_card,
            linescores=linescores,
            team_stats=team_stats,
            leaders=leaders,
            scoring_plays=scoring_plays,
            highlights=highlights[:6],
            youtube_highlights_url=youtube_highlights_url,
        )
        cache_store.set("live" if game_card.status_state == "in" else "scoreboard", cache_key, detail)
        return detail

    async def get_teams(self) -> TeamListResponse:
        cached = cache_store.get("teams", "all_teams")
        if cached is not None:
            return cached

        base_teams = [t.model_copy() for t in load_teams_meta()]
        records_map: dict[str, tuple[int, int, int, str]] = {}
        try:
            standings = await self.get_standings()
            for div in standings.divisions:
                for entry in div.teams:
                    rec = f"{entry.wins}-{entry.losses}" + (f"-{entry.ties}" if entry.ties else "")
                    records_map[entry.abbr] = (entry.wins, entry.losses, entry.ties, rec)
        except Exception:
            # Fallback seguro com metadados estáticos caso standings falhe
            pass

        enriched: list[TeamMeta] = []
        for team in base_teams:
            if team.abbr in records_map:
                w, l, ties, rec = records_map[team.abbr]
                enriched.append(team.model_copy(update={"wins": w, "losses": l, "ties": ties, "record": rec}))
            else:
                enriched.append(team)

        response = TeamListResponse(teams=enriched)
        cache_store.set("teams", "all_teams", response)
        return response

    async def get_team_detail(self, abbr: str, season: int | None = None) -> TeamDetailResponse | None:
        norm = normalize_abbr(abbr)
        meta = teams_by_abbr().get(norm)
        if meta is None:
            return None

        cache_key = f"{norm}:{season or 'current'}"
        cached = cache_store.get("teams", cache_key)
        if cached is not None:
            return cached

        team_meta = meta.model_copy()
        standing_summary: str | None = None
        schedule: list[TeamScheduleItem] = []
        roster: list[RosterPlayer] = []
        injuries: list[InjuryEntry] = []
        stats: list[TeamSeasonStat] = []

        try:
            team_raw = await self._get_json(f"{SITE_API_BASE}/teams/{meta.espn_id}")
            t_data = team_raw.get("team") or {}
            standing_summary = t_data.get("standingSummary")
            rec_items = ((t_data.get("record") or {}).get("items") or [])
            if rec_items:
                team_meta.record = rec_items[0].get("summary")
        except Exception:
            pass

        try:
            params = {"season": str(season)} if season else None
            sched_raw = await self._get_json(f"{SITE_API_BASE}/teams/{meta.espn_id}/schedule", params=params)
            for ev in sched_raw.get("events") or []:
                comp = (ev.get("competitions") or [{}])[0]
                competitors = comp.get("competitors") or []
                me = next((c for c in competitors if normalize_abbr((c.get("team") or {}).get("abbreviation")) == norm), None)
                opp = next((c for c in competitors if normalize_abbr((c.get("team") or {}).get("abbreviation")) != norm), None)
                if not me or not opp:
                    continue
                opp_abbr = normalize_abbr((opp.get("team") or {}).get("abbreviation"))
                opp_meta = teams_by_abbr().get(opp_abbr)
                status_type = ((comp.get("status") or {}).get("type") or {})
                state = status_type.get("state", "pre")
                me_score = me.get("score", {}).get("value") if isinstance(me.get("score"), dict) else me.get("score")
                opp_score = opp.get("score", {}).get("value") if isinstance(opp.get("score"), dict) else opp.get("score")
                me_int = int(float(me_score)) if me_score is not None and str(me_score) != "" else None
                opp_int = int(float(opp_score)) if opp_score is not None and str(opp_score) != "" else None
                result_letter = None
                if state == "post" and me_int is not None and opp_int is not None:
                    if me_int > opp_int:
                        result_letter = "W"
                    elif me_int < opp_int:
                        result_letter = "L"
                    else:
                        result_letter = "T"

                schedule.append(
                    TeamScheduleItem(
                        game_id=str(ev.get("id", "")),
                        week=int((ev.get("week") or {}).get("number") or 1),
                        season_type=int((ev.get("seasonType") or {}).get("type") or 2),
                        date_utc=str(ev.get("date") or ""),
                        opponent_abbr=opp_abbr,
                        opponent_name=opp_meta.name if opp_meta else ((opp.get("team") or {}).get("displayName") or opp_abbr),
                        opponent_logo=opp_meta.logo_url if opp_meta else f"https://a.espncdn.com/i/teamlogos/nfl/500/{opp_abbr.lower()}.png",
                        is_home=me.get("homeAway") == "home",
                        status_state=state,
                        status_detail=_normalize_status_detail(
                            state,
                            str(status_type.get("shortDetail") or status_type.get("description") or ""),
                            lang="pt-BR",
                        ),
                        team_score=me_int,
                        opponent_score=opp_int,
                        result=result_letter,
                    )
                )
        except Exception:
            pass

        try:
            roster_raw = await self._get_json(f"{SITE_API_BASE}/teams/{meta.espn_id}/roster")
            seen_player_ids: set[str] = set()
            for group in roster_raw.get("athletes") or []:
                raw_unit = str(group.get("position") or "").lower()
                group_unit: str | None = None
                if raw_unit == "defense":
                    group_unit = "defense"
                elif raw_unit in ("specialteam", "specialteams", "special_teams"):
                    group_unit = "special_teams"
                elif raw_unit == "offense":
                    group_unit = "offense"

                athletes_list = group.get("items") if isinstance(group, dict) and "items" in group else [group]
                for ath in athletes_list or []:
                    pid = str(ath.get("id") or "")
                    if not pid or pid in seen_player_ids:
                        continue
                    seen_player_ids.add(pid)
                    pos = ((ath.get("position") or {}).get("abbreviation")) or "-"
                    pos_upper = str(pos).upper()
                    if group_unit is not None:
                        unit = group_unit
                    elif pos_upper in DEFENSE_POSITIONS:
                        unit = "defense"
                    elif pos_upper in SPECIAL_TEAMS_POSITIONS:
                        unit = "special_teams"
                    else:
                        unit = "offense"
                    exp_raw = (ath.get("experience") or {}).get("years")
                    status_name = ((ath.get("status") or {}).get("name"))
                    headshot = ((ath.get("headshot") or {}).get("href"))
                    roster.append(
                        RosterPlayer(
                            id=pid,
                            name=str(ath.get("fullName") or ath.get("displayName") or ""),
                            jersey=str(ath.get("jersey")) if ath.get("jersey") is not None else None,
                            position=str(pos),
                            unit=unit,
                            age=ath.get("age"),
                            height=ath.get("displayHeight"),
                            weight=ath.get("displayWeight"),
                            experience=int(exp_raw) if exp_raw is not None else None,
                            status=status_name,
                            headshot_url=headshot,
                        )
                    )
                    for inj in ath.get("injuries") or []:
                        injuries.append(
                            InjuryEntry(
                                player_name=str(ath.get("fullName") or ath.get("displayName") or ""),
                                position=str(pos),
                                status=str(inj.get("status") or "Questionable"),
                                short_comment=inj.get("shortComment") or inj.get("longComment"),
                                date=inj.get("date"),
                            )
                        )
        except Exception:
            pass

        try:
            stats_raw = await self._get_json(f"{SITE_API_BASE}/teams/{meta.espn_id}/statistics")
            categories = ((stats_raw.get("results") or {}).get("stats") or {}).get("categories") or []
            preferred_keys = {
                "totalPointsPerGame",
                "totalYardsPerGame",
                "netPassingYardsPerGame",
                "rushingYardsPerGame",
                "thirdDownConvPct",
                "redzoneScoringPct",
                "sacks",
                "interceptions",
                "turnovers",
                "fumblesLost",
            }
            seen_stat_keys: set[str] = set()
            for cat in categories:
                for st in cat.get("stats") or []:
                    skey = str(st.get("name") or "")
                    if not skey or skey in seen_stat_keys:
                        continue
                    if skey in preferred_keys or len(stats) < 12:
                        seen_stat_keys.add(skey)
                        rank_val = st.get("rankDisplayValue")
                        stats.append(
                            TeamSeasonStat(
                                key=skey,
                                label=str(st.get("displayName") or skey),
                                value=str(st.get("displayValue") or st.get("value") or "0"),
                                rank=str(rank_val) if rank_val else None,
                            )
                        )
        except Exception:
            pass

        detail = TeamDetailResponse(
            team=team_meta,
            standing_summary=standing_summary,
            schedule=schedule,
            roster=roster,
            injuries=injuries,
            stats=stats[:12],
        )
        cache_store.set("teams", cache_key, detail)
        return detail

    def _collect_standing_entries(self, node: dict[str, Any], out: list[dict[str, Any]]) -> None:
        standings = node.get("standings") or {}
        for entry in standings.get("entries") or []:
            out.append(entry)
        for child in node.get("children") or []:
            self._collect_standing_entries(child, out)

    async def get_standings(self, season: int | None = None) -> StandingsResponse:
        cache_key = f"standings:{season or 'current'}"
        cached = cache_store.get("standings", cache_key)
        if cached is not None:
            return cached

        params = {"season": str(season)} if season else None
        raw = await self._get_json(STANDINGS_API_URL, params=params)

        entries: list[dict[str, Any]] = []
        self._collect_standing_entries(raw, entries)

        grouped: dict[tuple[str, str], list[StandingsTeamEntry]] = {}
        seen_abbrs: set[str] = set()

        for entry in entries:
            team_raw = entry.get("team") or {}
            abbr = normalize_abbr(team_raw.get("abbreviation"))
            if abbr in seen_abbrs:
                continue
            seen_abbrs.add(abbr)
            meta = teams_by_abbr().get(abbr)
            if not meta:
                continue

            stats_map: dict[str, Any] = {}
            for st in entry.get("stats") or []:
                name = st.get("name")
                if name:
                    stats_map[name] = st

            def _int_stat(key: str) -> int:
                val = (stats_map.get(key) or {}).get("value")
                return int(round(float(val))) if val is not None else 0

            def _float_stat(key: str) -> float:
                val = (stats_map.get(key) or {}).get("value")
                return round(float(val), 3) if val is not None else 0.0

            seed_val = (stats_map.get("playoffSeed") or {}).get("value")
            streak_val = (stats_map.get("streak") or {}).get("displayValue")

            team_entry = StandingsTeamEntry(
                abbr=abbr,
                name=meta.name,
                logo_url=meta.logo_url,
                wins=_int_stat("wins"),
                losses=_int_stat("losses"),
                ties=_int_stat("ties"),
                win_pct=_float_stat("winPercent"),
                points_for=_int_stat("pointsFor"),
                points_against=_int_stat("pointsAgainst"),
                point_diff=_int_stat("differential"),
                streak=str(streak_val) if streak_val else None,
                playoff_seed=int(seed_val) if seed_val is not None else None,
            )
            grouped.setdefault((meta.conference, meta.division), []).append(team_entry)

        order = [
            ("AFC", "East"),
            ("AFC", "North"),
            ("AFC", "South"),
            ("AFC", "West"),
            ("NFC", "East"),
            ("NFC", "North"),
            ("NFC", "South"),
            ("NFC", "West"),
        ]
        divisions: list[StandingsDivision] = []
        for conf, div in order:
            div_teams = grouped.get((conf, div), [])
            div_teams.sort(key=lambda t: (-t.win_pct, -t.wins, -t.point_diff))
            divisions.append(StandingsDivision(conference=conf, division=div, teams=div_teams))

        resolved_season = int(season or ((raw.get("seasons") or [{}])[0].get("year") if raw.get("seasons") else 2026) or 2026)
        response = StandingsResponse(season=resolved_season, divisions=divisions)
        cache_store.set("standings", cache_key, response)
        return response

    def _parse_news_articles(self, raw: dict[str, Any], language: str) -> list[NewsItem]:
        items: list[NewsItem] = []
        for idx, art in enumerate(raw.get("articles") or []):
            links = art.get("links") or {}
            web_url = ((links.get("web") or {}).get("href")) or ((links.get("mobile") or {}).get("href")) or "https://www.espn.com/nfl/"
            if not _is_nfl_article(art, str(web_url)):
                continue
            images = art.get("images") or []
            raw_image = None
            for image in images:
                if isinstance(image, dict) and image.get("url"):
                    raw_image = str(image["url"])
                    if (image.get("type") or "").lower() == "header":
                        break
            image_url = browser_safe_image_url(raw_image)

            team_abbrs: list[str] = []
            for cat in art.get("categories") or []:
                if cat.get("type") == "team" and cat.get("sportId") in (None, 28, "28"):
                    tid = str(cat.get("teamId") or ((cat.get("team") or {}).get("id") or ""))
                    meta = teams_by_id().get(tid)
                    if meta and meta.abbr not in team_abbrs:
                        team_abbrs.append(meta.abbr)

            raw_id = str(art.get("dataSourceIdentifier") or art.get("id") or f"espn-{language}-{idx}")
            items.append(
                NewsItem(
                    id=raw_id,
                    title=html.unescape(str(art.get("headline") or "")),
                    description=html.unescape(str(art.get("description") or "")),
                    url=str(web_url),
                    image_url=image_url,
                    published_at=_normalize_utc_iso(art.get("published")),
                    source="ESPN Brasil" if language == "pt" else "ESPN",
                    language=language,
                    team_abbrs=team_abbrs,
                )
            )
        return items

    async def get_news(
        self,
        lang: str = "pt-BR",
        team: str | None = None,
        limit: int = 20,
        include_en: bool = True,
    ) -> NewsResponse:
        is_pt = lang.lower().startswith("pt")
        norm_team = normalize_abbr(team) if team else None
        cache_key = f"news:{lang}:{norm_team}:{limit}:{include_en}"
        cached = cache_store.get("news", cache_key)
        if cached is not None:
            return cached

        team_meta = teams_by_abbr().get(norm_team) if norm_team else None
        base_params: dict[str, Any] = {"limit": str(min(limit, 50))}
        if team_meta:
            base_params["team"] = team_meta.espn_id

        collected: list[NewsItem] = []
        seen_keys: set[str] = set()
        seen_story_ids: set[str] = set()

        def _add_item(item: NewsItem, force_team: bool = False) -> None:
            story_id = _story_id(item.url)
            # O RSS da ESPN repete a matéria da API sem foto. Fica a versão que já tem imagem.
            if story_id and story_id in seen_story_ids:
                return
            dedupe_url = item.url.strip().lower()
            dedupe_title = item.title.strip().lower()
            if dedupe_url in seen_keys or dedupe_title in seen_keys:
                return
            if norm_team and not force_team and norm_team not in item.team_abbrs:
                return
            seen_keys.add(dedupe_url)
            seen_keys.add(dedupe_title)
            if story_id:
                seen_story_ids.add(story_id)
            if force_team and team_meta and team_meta.abbr not in item.team_abbrs:
                item.team_abbrs.append(team_meta.abbr)
            collected.append(item)

        if is_pt:
            try:
                pt_params = {**base_params, "lang": "pt", "region": "br"}
                pt_raw = await self._get_json(f"{SITE_API_BASE}/news", params=pt_params)
                for item in self._parse_news_articles(pt_raw, language="pt"):
                    _add_item(item, force_team=bool(team_meta))
            except Exception:
                pass

        if not is_pt or (include_en and len(collected) < limit):
            try:
                en_params = {**base_params, "lang": "en", "region": "us"}
                en_raw = await self._get_json(f"{SITE_API_BASE}/news", params=en_params)
                for item in self._parse_news_articles(en_raw, language="en"):
                    _add_item(item, force_team=bool(team_meta))
            except Exception:
                pass

        try:
            rss_items = await fetch_rss_news(
                teams=load_teams_meta(),
                lang=lang,
                include_en=include_en,
                transport=self._transport,
            )
            for item in rss_items:
                _add_item(item, force_team=False)
        except Exception:
            pass

        collected.sort(key=lambda x: x.published_at, reverse=True)
        if is_pt and include_en:
            pt_items = [item for item in collected if item.language == "pt"]
            en_items = [item for item in collected if item.language != "pt"]
            if pt_items and en_items:
                pt_quota = min(len(pt_items), max(limit // 2, limit - len(en_items)))
                en_quota = min(len(en_items), limit - pt_quota)
                balanced = pt_items[:pt_quota] + en_items[:en_quota]
                balanced.sort(key=lambda x: x.published_at, reverse=True)
                final_items = balanced
            else:
                final_items = collected[:limit]
        else:
            final_items = collected[:limit]

        try:
            await enrich_missing_news_images(final_items, transport=self._transport)
        except Exception:
            logger.warning("Falha ao completar fotos ausentes das notícias", exc_info=True)

        response = NewsResponse(items=final_items)
        cache_store.set("news", cache_key, response)
        return response
