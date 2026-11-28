"""Endpoints de jogos (Scoreboard semanal e detalhe da partida)."""

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.schemas.nfl import GameDetailResponse, ScoreboardResponse
from app.services.broadcast_service import load_db_broadcast_overrides
from app.services.calendar_service import generate_single_game_ics
from app.services.espn_client import ESPNClient

router = APIRouter(prefix="/games", tags=["Games"])


def get_espn_client() -> ESPNClient:
    return ESPNClient()


@router.get("", response_model=ScoreboardResponse)
async def list_games(
    season: int | None = Query(default=None, ge=1999, le=2035),
    season_type: int | None = Query(default=None, ge=1, le=3),
    week: int | None = Query(default=None, ge=1, le=22),
    region: str = Query(default="BR", pattern="^(BR|US|br|us)$"),
    lang: str = Query(default="pt-BR"),
    team: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    client: ESPNClient = Depends(get_espn_client),
) -> ScoreboardResponse:
    db_overrides = await load_db_broadcast_overrides(db)
    try:
        return await client.get_scoreboard(
            season=season,
            season_type=season_type,
            week=week,
            region=region.upper(),
            lang=lang,
            team=team,
            db_overrides=db_overrides,
        )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"ESPN scoreboard unavailable: {exc}") from exc


@router.get("/{game_id}", response_model=GameDetailResponse)
async def get_game_detail(
    game_id: str,
    region: str = Query(default="BR", pattern="^(BR|US|br|us)$"),
    lang: str = Query(default="pt-BR"),
    db: AsyncSession = Depends(get_db),
    client: ESPNClient = Depends(get_espn_client),
) -> GameDetailResponse:
    db_overrides = await load_db_broadcast_overrides(db)
    try:
        return await client.get_game_summary(
            game_id=game_id,
            region=region.upper(),
            lang=lang,
            db_overrides=db_overrides,
        )
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 404:
            raise HTTPException(status_code=404, detail="Game not found") from exc
        raise HTTPException(status_code=502, detail=f"ESPN game detail unavailable: {exc}") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"ESPN game detail unavailable: {exc}") from exc


@router.get("/{game_id}/calendar.ics")
async def export_game_ics(
    game_id: str,
    region: str = Query(default="BR", pattern="^(BR|US|br|us)$"),
    lang: str = Query(default="pt-BR"),
    client: ESPNClient = Depends(get_espn_client),
) -> Response:
    try:
        detail = await client.get_game_summary(game_id=game_id, region=region.upper(), lang=lang)
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"ESPN game unavailable: {exc}") from exc

    ics_bytes = generate_single_game_ics(detail.game, lang=lang)
    return Response(
        content=ics_bytes,
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="nfl-game-{game_id}.ics"'},
    )
