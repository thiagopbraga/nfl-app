"""Endpoints de classificação da NFL e Playoff Picture."""

from fastapi import APIRouter, Depends, HTTPException, Query
import httpx

from app.schemas.nfl import PlayoffPictureResponse, StandingsResponse
from app.services.espn_client import ESPNClient
from app.services.playoff_service import build_playoff_picture

router = APIRouter(tags=["Standings & Playoffs"])


def get_espn_client() -> ESPNClient:
    return ESPNClient()


@router.get("/standings", response_model=StandingsResponse)
async def get_standings(
    season: int | None = Query(default=None, ge=1999, le=2035),
    client: ESPNClient = Depends(get_espn_client),
) -> StandingsResponse:
    try:
        return await client.get_standings(season=season)
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"ESPN standings unavailable: {exc}") from exc


@router.get("/playoff-picture", response_model=PlayoffPictureResponse)
async def get_playoff_picture(
    season: int | None = Query(default=None, ge=1999, le=2035),
    client: ESPNClient = Depends(get_espn_client),
) -> PlayoffPictureResponse:
    try:
        standings = await client.get_standings(season=season)
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"ESPN standings unavailable: {exc}") from exc
    return build_playoff_picture(standings)
