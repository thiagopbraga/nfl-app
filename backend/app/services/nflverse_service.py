"""Sincronização e consultas históricas multi-temporada usando nflreadpy (nflverse)."""

import asyncio
from datetime import datetime
from typing import Any

import nflreadpy as nfl
from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import HistoricalGame
from app.schemas.nfl import (
    HeadToHeadResponse,
    HistoricalGameItem,
    HistorySeasonsResponse,
    SeasonHistorySummary,
    SeasonTeamRecord,
    SuperBowlEntry,
)
from app.services.espn_client import normalize_abbr, teams_by_abbr

HISTORICAL_ABBR_ALIASES: dict[str, str] = {
    "WAS": "WSH",
    "LA": "LAR",
    "OAK": "LV",
    "SD": "LAC",
    "STL": "LAR",
}


def normalize_historical_abbr(abbr: str | None) -> str:
    if not abbr:
        return "NFL"
    upper = abbr.strip().upper()
    return HISTORICAL_ABBR_ALIASES.get(upper, normalize_abbr(upper))


def _load_schedules_sync(seasons: list[int]) -> list[dict[str, Any]]:
    """Carrega schedules do nflverse temporada a temporada, tolerando anos ainda indisponíveis."""
    all_rows: list[dict[str, Any]] = []
    for yr in seasons:
        try:
            df = nfl.load_schedules([yr])
            all_rows.extend(df.to_dicts())
        except Exception:
            continue
    return all_rows


def _to_int_or_none(val: Any) -> int | None:
    if val is None:
        return None
    try:
        return int(val)
    except (TypeError, ValueError):
        return None


async def ensure_history_synced(
    db: AsyncSession,
    start_season: int = 2006,
    end_season: int | None = None,
    force: bool = False,
) -> int:
    """Garante que os jogos históricos (2006 até temporada atual) estejam persistidos no banco."""
    resolved_end = end_season or datetime.now().year
    if resolved_end < start_season:
        resolved_end = start_season

    existing_count = int(await db.scalar(select(func.count()).select_from(HistoricalGame)) or 0)

    seasons_to_fetch: list[int] = []
    if force or existing_count == 0:
        seasons_to_fetch = list(range(start_season, resolved_end + 1))
    elif existing_count >= 50:
        min_db = await db.scalar(select(func.min(HistoricalGame.season)))
        max_db = await db.scalar(select(func.max(HistoricalGame.season)))
        if min_db is not None and int(min_db) > start_season:
            seasons_to_fetch.extend(range(start_season, int(min_db)))
        if max_db is not None and int(max_db) < resolved_end:
            seasons_to_fetch.extend(range(int(max_db) + 1, resolved_end + 1))

    if not seasons_to_fetch:
        return existing_count

    rows = await asyncio.to_thread(_load_schedules_sync, seasons_to_fetch)
    if not rows:
        return existing_count

    if force:
        await db.execute(delete(HistoricalGame))

    seen_ids: set[str] = set()
    upserted = 0
    for row in rows:
        gid = str(row.get("game_id") or "").strip()
        if not gid or gid in seen_ids:
            continue
        seen_ids.add(gid)

        away_score = _to_int_or_none(row.get("away_score"))
        home_score = _to_int_or_none(row.get("home_score"))
        obj = HistoricalGame(
            game_id=gid,
            season=int(row.get("season") or start_season),
            game_type=str(row.get("game_type") or "REG"),
            week=int(row.get("week") or 1),
            gameday=str(row.get("gameday") or ""),
            away_team=normalize_historical_abbr(row.get("away_team")),
            home_team=normalize_historical_abbr(row.get("home_team")),
            away_score=away_score,
            home_score=home_score,
            stadium=str(row.get("stadium")) if row.get("stadium") else None,
            overtime=bool(row.get("overtime") or 0),
        )
        await db.merge(obj)
        upserted += 1

    await db.commit()
    return upserted if force else int(await db.scalar(select(func.count()).select_from(HistoricalGame)) or upserted)


def _to_game_item(row: HistoricalGame) -> HistoricalGameItem:
    winner = None
    if row.away_score is not None and row.home_score is not None:
        if row.home_score > row.away_score:
            winner = row.home_team
        elif row.away_score > row.home_score:
            winner = row.away_team
        else:
            winner = "TIE"

    return HistoricalGameItem(
        game_id=row.game_id,
        season=row.season,
        game_type=row.game_type,
        week=row.week,
        gameday=row.gameday,
        away_team=row.away_team,
        home_team=row.home_team,
        away_score=row.away_score,
        home_score=row.home_score,
        stadium=row.stadium,
        overtime=row.overtime,
        winner=winner,
    )


def _build_super_bowl_entry(row: HistoricalGame) -> SuperBowlEntry | None:
    if row.away_score is None or row.home_score is None:
        return None
    teams_map = teams_by_abbr()
    if row.home_score >= row.away_score:
        champ_abbr, champ_score = row.home_team, row.home_score
        run_abbr, run_score = row.away_team, row.away_score
    else:
        champ_abbr, champ_score = row.away_team, row.away_score
        run_abbr, run_score = row.home_team, row.home_score

    champ_meta = teams_map.get(champ_abbr)
    run_meta = teams_map.get(run_abbr)
    return SuperBowlEntry(
        season=row.season,
        gameday=row.gameday,
        champion_abbr=champ_abbr,
        champion_name=champ_meta.name if champ_meta else champ_abbr,
        champion_logo=champ_meta.logo_url if champ_meta else f"https://a.espncdn.com/i/teamlogos/nfl/500/{champ_abbr.lower()}.png",
        champion_score=champ_score,
        runner_up_abbr=run_abbr,
        runner_up_name=run_meta.name if run_meta else run_abbr,
        runner_up_logo=run_meta.logo_url if run_meta else f"https://a.espncdn.com/i/teamlogos/nfl/500/{run_abbr.lower()}.png",
        runner_up_score=run_score,
        stadium=row.stadium,
    )


async def get_super_bowls(db: AsyncSession, limit: int = 15) -> list[SuperBowlEntry]:
    await ensure_history_synced(db)
    stmt = (
        select(HistoricalGame)
        .where(HistoricalGame.game_type == "SB")
        .order_by(HistoricalGame.season.desc())
        .limit(limit)
    )
    rows = (await db.execute(stmt)).scalars().all()
    entries = [_build_super_bowl_entry(r) for r in rows]
    return [e for e in entries if e is not None]


async def get_seasons_summary(
    db: AsyncSession,
    from_year: int = 2006,
    to_year: int | None = None,
) -> HistorySeasonsResponse:
    resolved_to = to_year or datetime.now().year
    await ensure_history_synced(db, start_season=min(from_year, 2006), end_season=resolved_to)
    stmt = (
        select(HistoricalGame)
        .where(HistoricalGame.season >= from_year, HistoricalGame.season <= resolved_to)
        .order_by(HistoricalGame.season.desc(), HistoricalGame.week.asc())
    )
    rows = (await db.execute(stmt)).scalars().all()
    teams_map = teams_by_abbr()

    by_season: dict[int, list[HistoricalGame]] = {}
    for r in rows:
        by_season.setdefault(r.season, []).append(r)

    summaries: list[SeasonHistorySummary] = []
    for season_year in sorted(by_season.keys(), reverse=True):
        s_rows = by_season[season_year]
        sb_row = next((r for r in s_rows if r.game_type == "SB"), None)
        playoff_games = [
            _to_game_item(r)
            for r in s_rows
            if r.game_type != "REG" and r.home_score is not None and r.away_score is not None
        ]

        standings_acc: dict[str, dict[str, int]] = {}
        for r in s_rows:
            if r.game_type != "REG" or r.home_score is None or r.away_score is None:
                continue
            for abbr, pf, pa in (
                (r.home_team, r.home_score, r.away_score),
                (r.away_team, r.away_score, r.home_score),
            ):
                acc = standings_acc.setdefault(
                    abbr,
                    {"wins": 0, "losses": 0, "ties": 0, "pf": 0, "pa": 0},
                )
                acc["pf"] += pf
                acc["pa"] += pa
                if pf > pa:
                    acc["wins"] += 1
                elif pf < pa:
                    acc["losses"] += 1
                else:
                    acc["ties"] += 1

        standings_list: list[SeasonTeamRecord] = []
        for abbr, acc in standings_acc.items():
            meta = teams_map.get(abbr)
            if not meta:
                continue
            standings_list.append(
                SeasonTeamRecord(
                    abbr=abbr,
                    name=meta.name,
                    logo_url=meta.logo_url,
                    conference=meta.conference,
                    division=meta.division,
                    wins=acc["wins"],
                    losses=acc["losses"],
                    ties=acc["ties"],
                    points_for=acc["pf"],
                    points_against=acc["pa"],
                )
            )
        standings_list.sort(key=lambda s: (s.conference, s.division, -s.wins, s.losses, -(s.points_for - s.points_against)))

        summaries.append(
            SeasonHistorySummary(
                season=season_year,
                super_bowl=_build_super_bowl_entry(sb_row) if sb_row else None,
                playoff_games=playoff_games,
                standings=standings_list,
            )
        )

    return HistorySeasonsResponse(seasons=summaries)


async def get_head_to_head(
    db: AsyncSession,
    team_a: str,
    team_b: str,
    years: int = 10,
) -> HeadToHeadResponse | None:
    target_start = min(2006, datetime.now().year - years + 1)
    await ensure_history_synced(db, start_season=target_start, end_season=datetime.now().year)
    abbr_a = normalize_historical_abbr(team_a)
    abbr_b = normalize_historical_abbr(team_b)
    teams_map = teams_by_abbr()
    meta_a = teams_map.get(abbr_a)
    meta_b = teams_map.get(abbr_b)
    if not meta_a or not meta_b:
        return None

    max_season = await db.scalar(select(func.max(HistoricalGame.season))) or datetime.now().year
    min_season = int(max_season) - years + 1

    stmt = (
        select(HistoricalGame)
        .where(
            HistoricalGame.season >= min_season,
            HistoricalGame.home_score.is_not(None),
            HistoricalGame.away_score.is_not(None),
            or_(
                (HistoricalGame.home_team == abbr_a) & (HistoricalGame.away_team == abbr_b),
                (HistoricalGame.home_team == abbr_b) & (HistoricalGame.away_team == abbr_a),
            ),
        )
        .order_by(HistoricalGame.season.desc(), HistoricalGame.week.desc())
    )
    rows = (await db.execute(stmt)).scalars().all()

    a_wins = 0
    b_wins = 0
    ties = 0
    a_pts_total = 0
    b_pts_total = 0
    completed = 0
    playoff_count = 0
    items: list[HistoricalGameItem] = []

    for r in rows:
        if r.home_score is None or r.away_score is None:
            continue
        item = _to_game_item(r)
        items.append(item)
        if r.game_type != "REG":
            playoff_count += 1
        completed += 1
        a_pts = r.home_score if r.home_team == abbr_a else r.away_score
        b_pts = r.away_score if r.home_team == abbr_a else r.home_score
        a_pts_total += a_pts
        b_pts_total += b_pts
        if a_pts > b_pts:
            a_wins += 1
        elif b_pts > a_pts:
            b_wins += 1
        else:
            ties += 1

    return HeadToHeadResponse(
        team_a=meta_a,
        team_b=meta_b,
        years=years,
        total_games=completed,
        team_a_wins=a_wins,
        team_b_wins=b_wins,
        ties=ties,
        team_a_avg_points=round(a_pts_total / completed, 1) if completed else 0.0,
        team_b_avg_points=round(b_pts_total / completed, 1) if completed else 0.0,
        playoff_games_count=playoff_count,
        games=items,
    )
