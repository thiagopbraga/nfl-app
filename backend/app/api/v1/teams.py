"""Endpoints de franquias da NFL."""

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response

from app.schemas.nfl import TeamDetailResponse, TeamListResponse
from app.services.calendar_service import generate_team_schedule_ics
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


@router.get("/{abbr}/schedule.ics")
async def export_team_schedule_ics(
    abbr: str,
    season: int | None = Query(default=None, ge=1999, le=2035),
    lang: str = Query(default="pt-BR"),
    client: ESPNClient = Depends(get_espn_client),
) -> Response:
    detail = await client.get_team_detail(abbr=abbr, season=season)
    if detail is None:
        raise HTTPException(status_code=404, detail=f"Team '{abbr}' not found")
    ics_bytes = generate_team_schedule_ics(detail, lang=lang)
    filename = f"nfl-{detail.team.abbr.lower()}-schedule.ics"
    return Response(
        content=ics_bytes,
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
