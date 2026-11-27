"""Endpoints de franquias da NFL."""

from fastapi import APIRouter, Depends, HTTPException, Query

from app.schemas.nfl import TeamDetailResponse, TeamListResponse
from app.services.espn_client import ESPNClient

router = APIRouter(prefix="/teams", tags=["Teams"])


def get_espn_client() -> ESPNClient:
    return ESPNClient()


@router.get("", response_model=TeamListResponse)
async def list_teams(client: ESPNClient = Depends(get_espn_client)) -> TeamListResponse:
    return await client.get_teams()


@router.get("/{abbr}", response_model=TeamDetailResponse)
async def get_team_detail(
    abbr: str,
    season: int | None = Query(default=None, ge=1999, le=2035),
    client: ESPNClient = Depends(get_espn_client),
) -> TeamDetailResponse:
    detail = await client.get_team_detail(abbr=abbr, season=season)
    if detail is None:
        raise HTTPException(status_code=404, detail=f"Team '{abbr}' not found")
    return detail
