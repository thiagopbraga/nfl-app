"""Endpoints de notícias bilíngues da NFL."""

from fastapi import APIRouter, Depends, Query

from app.schemas.nfl import NewsResponse
from app.services.espn_client import ESPNClient

router = APIRouter(prefix="/news", tags=["News"])


def get_espn_client() -> ESPNClient:
    return ESPNClient()


@router.get("", response_model=NewsResponse)
async def list_news(
    lang: str = Query(default="pt-BR"),
    team: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=50),
    include_en: bool = Query(default=True),
    client: ESPNClient = Depends(get_espn_client),
) -> NewsResponse:
    return await client.get_news(lang=lang, team=team, limit=limit, include_en=include_en)
