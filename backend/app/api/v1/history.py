"""Endpoints históricos multi-temporada, Super Bowls e comparador Head-to-Head."""

from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.schemas.nfl import HeadToHeadResponse, HistorySeasonsResponse, SuperBowlEntry
from app.services.nflverse_service import (
    ensure_history_synced,
    get_head_to_head,
    get_seasons_summary,
    get_super_bowls,
)

router = APIRouter(prefix="/history", tags=["History"])


@router.get("/seasons", response_model=HistorySeasonsResponse)
async def history_seasons(
    from_year: int = Query(default=2006, ge=1999, le=2030),
    to_year: int | None = Query(default=None, ge=1999, le=2030),
    db: AsyncSession = Depends(get_db),
) -> HistorySeasonsResponse:
    resolved_to = to_year or datetime.now().year
    if from_year > resolved_to:
        raise HTTPException(status_code=400, detail="from_year must be <= to_year")
    return await get_seasons_summary(db, from_year=from_year, to_year=resolved_to)


@router.get("/superbowls", response_model=list[SuperBowlEntry])
async def history_super_bowls(
    limit: int = Query(default=15, ge=1, le=30),
    db: AsyncSession = Depends(get_db),
) -> list[SuperBowlEntry]:
    return await get_super_bowls(db, limit=limit)


@router.get("/h2h", response_model=HeadToHeadResponse)
async def history_head_to_head(
    team_a: str = Query(..., min_length=2, max_length=4),
    team_b: str = Query(..., min_length=2, max_length=4),
    years: int = Query(default=10, ge=1, le=30),
    db: AsyncSession = Depends(get_db),
) -> HeadToHeadResponse:
    if team_a.strip().upper() == team_b.strip().upper():
        raise HTTPException(status_code=400, detail="Choose two different teams")
    result = await get_head_to_head(db, team_a=team_a, team_b=team_b, years=years)
    if result is None:
        raise HTTPException(status_code=404, detail="One or both teams were not found")
    return result


@router.post("/sync")
async def sync_history(
    start_season: int = Query(default=2016, ge=1999, le=2030),
    end_season: int = Query(default=2025, ge=1999, le=2030),
    force: bool = Query(default=True),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int | str]:
    count = await ensure_history_synced(
        db,
        start_season=start_season,
        end_season=end_season,
        force=force,
    )
    return {"status": "ok", "games_count": count}
