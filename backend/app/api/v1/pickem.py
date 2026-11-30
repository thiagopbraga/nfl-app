"""Endpoints de Pick'em na nuvem e ligas privadas entre amigos."""

from datetime import datetime, timezone
import secrets

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.entities import LeagueMember, PickemLeague, User, UserPick
from app.schemas.nfl import (
    CreateLeagueRequest,
    JoinLeagueRequest,
    LeagueLeaderboardEntry,
    LeagueLeaderboardResponse,
    LeagueSummary,
    PickItem,
    SavePicksRequest,
    UserPicksResponse,
)
from app.services.espn_client import ESPNClient, normalize_abbr

router = APIRouter(prefix="/pickem", tags=["Pick'em Social"])

INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def get_espn_client() -> ESPNClient:
    return ESPNClient()


def _generate_invite_code() -> str:
    return "".join(secrets.choice(INVITE_ALPHABET) for _ in range(6))


def _parse_utc(date_str: str) -> datetime | None:
    if not date_str:
        return None
    try:
        return datetime.fromisoformat(date_str.replace("Z", "+00:00")).astimezone(timezone.utc)
    except ValueError:
        return None


def _pick_is_valid_for_game(
    pick: UserPick,
    kickoff: datetime | None,
    valid_teams: set[str],
) -> bool:
    if pick.picked_team not in valid_teams:
        return False
    updated_at = pick.updated_at
    updated_utc = (
        updated_at.replace(tzinfo=timezone.utc)
        if updated_at.tzinfo is None
        else updated_at.astimezone(timezone.utc)
    )
    if kickoff is not None and updated_utc >= kickoff:
        return False
    return True


@router.get("/picks", response_model=UserPicksResponse)
async def get_my_picks(
    season: int | None = Query(default=None),
    week: int | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    client: ESPNClient = Depends(get_espn_client),
) -> UserPicksResponse:
    stmt = select(UserPick).where(UserPick.user_id == user.id)
    if season is not None:
        stmt = stmt.where(UserPick.season == season)
    if week is not None:
        stmt = stmt.where(UserPick.week == week)
    rows = (await db.execute(stmt)).scalars().all()

    if season is not None and week is not None and rows:
        sb = await client.get_scoreboard(season=season, week=week, region="BR", lang="pt-BR")
        kickoff_by_game: dict[str, datetime | None] = {}
        valid_teams_by_game: dict[str, set[str]] = {}
        for g in sb.games:
            kickoff_by_game[g.id] = _parse_utc(g.date_utc)
            valid_teams_by_game[g.id] = {g.home.team_abbr, g.away.team_abbr}

        valid_rows: list[UserPick] = []
        purged = False
        for r in rows:
            valid_teams = valid_teams_by_game.get(r.game_id)
            if valid_teams is not None and not _pick_is_valid_for_game(
                r, kickoff_by_game.get(r.game_id), valid_teams
            ):
                await db.delete(r)
                purged = True
                continue
            valid_rows.append(r)
        if purged:
            await db.commit()
        rows = valid_rows

    return UserPicksResponse(
        picks=[
            PickItem(
                game_id=r.game_id,
                season=r.season,
                week=r.week,
                picked_team=r.picked_team,
            )
            for r in rows
        ]
    )


@router.put("/picks", response_model=UserPicksResponse)
async def save_my_picks(
    payload: SavePicksRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    client: ESPNClient = Depends(get_espn_client),
) -> UserPicksResponse:
    now = datetime.now(timezone.utc)
    saved: list[PickItem] = []

    games_by_id: dict[str, object] = {}
    season_weeks = {(item.season, item.week) for item in payload.picks}
    for season_val, week_val in season_weeks:
        sb = await client.get_scoreboard(
            season=season_val,
            week=week_val,
            region="BR",
            lang="pt-BR",
        )
        for g in sb.games:
            games_by_id[g.id] = g

    for item in payload.picks:
        game = games_by_id.get(item.game_id)
        if game is None:
            raise HTTPException(
                status_code=400,
                detail=f"Game '{item.game_id}' not found in season {item.season} week {item.week}",
            )
        kickoff = _parse_utc(game.date_utc)
        if game.status_state != "pre" or (kickoff is not None and kickoff <= now):
            raise HTTPException(
                status_code=400,
                detail="Picks cannot be saved for games that have already started or finished",
            )

        norm_pick = normalize_abbr(item.picked_team)
        valid_teams = {game.home.team_abbr, game.away.team_abbr}
        if norm_pick not in valid_teams:
            raise HTTPException(
                status_code=400,
                detail=f"Team '{norm_pick}' is not part of this matchup",
            )

        existing = await db.scalar(
            select(UserPick).where(
                UserPick.user_id == user.id,
                UserPick.game_id == item.game_id,
            )
        )
        if existing is None:
            existing = UserPick(
                user_id=user.id,
                game_id=item.game_id,
                season=item.season,
                week=item.week,
                picked_team=norm_pick,
                updated_at=now,
            )
            db.add(existing)
        else:
            existing.season = item.season
            existing.week = item.week
            existing.picked_team = norm_pick
            existing.updated_at = now
        saved.append(
            PickItem(
                game_id=item.game_id,
                season=item.season,
                week=item.week,
                picked_team=norm_pick,
            )
        )

    await db.commit()
    return UserPicksResponse(picks=saved)


async def _league_summary(db: AsyncSession, league: PickemLeague) -> LeagueSummary:
    count = await db.scalar(
        select(func.count()).select_from(LeagueMember).where(LeagueMember.league_id == league.id)
    )
    return LeagueSummary(
        id=league.id,
        name=league.name,
        invite_code=league.invite_code,
        owner_id=league.owner_id,
        member_count=int(count or 0),
    )


@router.get("/leagues", response_model=list[LeagueSummary])
async def list_my_leagues(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[LeagueSummary]:
    stmt = (
        select(PickemLeague)
        .join(LeagueMember, LeagueMember.league_id == PickemLeague.id)
        .where(LeagueMember.user_id == user.id)
        .order_by(PickemLeague.created_at.desc())
    )
    leagues = (await db.execute(stmt)).scalars().all()
    return [await _league_summary(db, lg) for lg in leagues]


@router.post("/leagues", response_model=LeagueSummary, status_code=status.HTTP_201_CREATED)
async def create_league(
    payload: CreateLeagueRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LeagueSummary:
    code = _generate_invite_code()
    while await db.scalar(select(PickemLeague).where(PickemLeague.invite_code == code)) is not None:
        code = _generate_invite_code()

    league = PickemLeague(
        name=payload.name.strip(),
        invite_code=code,
        owner_id=user.id,
    )
    db.add(league)
    await db.flush()

    db.add(LeagueMember(league_id=league.id, user_id=user.id))
    await db.commit()
    await db.refresh(league)
    return await _league_summary(db, league)


@router.post("/leagues/join", response_model=LeagueSummary)
async def join_league(
    payload: JoinLeagueRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LeagueSummary:
    code = payload.invite_code.strip().upper()
    league = await db.scalar(select(PickemLeague).where(PickemLeague.invite_code == code))
    if league is None:
        raise HTTPException(status_code=404, detail="League invite code not found")

    existing_member = await db.get(LeagueMember, (league.id, user.id))
    if existing_member is None:
        db.add(LeagueMember(league_id=league.id, user_id=user.id))
        await db.commit()

    return await _league_summary(db, league)


@router.get("/leagues/{league_id}/leaderboard", response_model=LeagueLeaderboardResponse)
async def league_leaderboard(
    league_id: int,
    season: int | None = Query(default=None),
    week: int | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    client: ESPNClient = Depends(get_espn_client),
) -> LeagueLeaderboardResponse:
    league = await db.get(PickemLeague, league_id)
    if league is None:
        raise HTTPException(status_code=404, detail="League not found")

    membership = await db.get(LeagueMember, (league_id, user.id))
    if membership is None:
        raise HTTPException(status_code=403, detail="Not a member of this league")

    scoreboard = await client.get_scoreboard(season=season, week=week, region="BR", lang="pt-BR")
    winners_by_game: dict[str, str | None] = {}
    finished_games: set[str] = set()
    kickoff_by_game: dict[str, datetime | None] = {}
    valid_teams_by_game: dict[str, set[str]] = {}
    for g in scoreboard.games:
        kickoff_by_game[g.id] = _parse_utc(g.date_utc)
        valid_teams_by_game[g.id] = {g.home.team_abbr, g.away.team_abbr}
        if g.status_state == "post":
            finished_games.add(g.id)
            if g.home.winner:
                winners_by_game[g.id] = g.home.team_abbr
            elif g.away.winner:
                winners_by_game[g.id] = g.away.team_abbr
            else:
                winners_by_game[g.id] = None

    members = (
        await db.execute(
            select(User)
            .join(LeagueMember, LeagueMember.user_id == User.id)
            .where(LeagueMember.league_id == league_id)
        )
    ).scalars().all()

    member_ids = [m.id for m in members]
    picks_stmt = select(UserPick).where(
        UserPick.user_id.in_(member_ids),
        UserPick.season == scoreboard.season,
        UserPick.week == scoreboard.week,
    )
    picks_rows = (await db.execute(picks_stmt)).scalars().all()
    picks_by_user: dict[int, list[UserPick]] = {}
    purged_invalid = False
    for p in picks_rows:
        valid_teams = valid_teams_by_game.get(p.game_id)
        if valid_teams is None or not _pick_is_valid_for_game(
            p, kickoff_by_game.get(p.game_id), valid_teams
        ):
            await db.delete(p)
            purged_invalid = True
            continue
        picks_by_user.setdefault(p.user_id, []).append(p)
    if purged_invalid:
        await db.commit()

    raw_entries: list[LeagueLeaderboardEntry] = []
    for member in members:
        correct = 0
        wrong = 0
        pending = 0
        for p in picks_by_user.get(member.id, []):
            if p.game_id in finished_games:
                winner = winners_by_game.get(p.game_id)
                if winner and winner == p.picked_team:
                    correct += 1
                elif winner:
                    wrong += 1
                else:
                    pending += 1
            else:
                pending += 1
        decided = correct + wrong
        accuracy = round((correct / decided) * 100, 1) if decided > 0 else 0.0
        raw_entries.append(
            LeagueLeaderboardEntry(
                rank=0,
                user_id=member.id,
                display_name=member.display_name,
                favorite_team=member.favorite_team,
                correct=correct,
                wrong=wrong,
                pending=pending,
                accuracy=accuracy,
            )
        )

    raw_entries.sort(key=lambda e: (-e.correct, -e.accuracy, e.wrong, e.display_name.lower()))
    ranked = [entry.model_copy(update={"rank": idx}) for idx, entry in enumerate(raw_entries, start=1)]

    return LeagueLeaderboardResponse(
        league=await _league_summary(db, league),
        season=scoreboard.season,
        week=scoreboard.week,
        entries=ranked,
    )
