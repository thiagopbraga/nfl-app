"""Endpoints de classificação da NFL."""

from fastapi import APIRouter, Depends, HTTPException, Query
import httpx

from app.schemas.nfl import StandingsResponse
from app.services.espn_client import ESPNClient

router = APIRouter(prefix="/standings", tags=["Standings"])


def get_espn_client() -> ESPNClient:
    return ESPNClient()


@router.get("", response_model=StandingsResponse)
async def get_standings(
    season: int | None = Query(default=None, ge=1999, le=2035),
    client: ESPNClient = Depends(get_espn_client),
) -> StandingsResponse:
    try:
        return await client.get_standings(season=season)
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"ESPN standings unavailable: {exc}") from exc
