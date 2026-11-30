"""Endpoints de notícias bilíngues da NFL e tradução EN -> PT-BR."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.schemas.nfl import NewsResponse, TranslateNewsRequest, TranslateNewsResponse
from app.services.espn_client import ESPNClient
from app.services.translator_service import TranslationUnavailableError, translate_news_article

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


@router.post("/translate", response_model=TranslateNewsResponse)
async def translate_news(
    payload: TranslateNewsRequest,
    db: AsyncSession = Depends(get_db),
) -> TranslateNewsResponse:
    try:
        return await translate_news_article(payload, db=db)
    except TranslationUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
