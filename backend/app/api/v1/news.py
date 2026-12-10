"""Endpoints de notícias bilíngues da NFL e tradução EN -> PT-BR."""

import logging

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.schemas.nfl import NewsResponse, TranslateNewsRequest, TranslateNewsResponse
from app.services.espn_client import ESPNClient
from app.services.rss_service import NewsImageError, fetch_allowlisted_news_image
from app.services.translator_service import TranslationUnavailableError, translate_news_article

logger = logging.getLogger(__name__)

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


@router.get("/image")
async def proxy_news_image(src: str = Query(min_length=8, max_length=2000)) -> Response:
    """Entrega fotos de hosts que o navegador não consegue baixar direto."""
    try:
        data, media_type = await fetch_allowlisted_news_image(src)
    except NewsImageError as exc:
        logger.info("News image rejected: %s", exc)
        raise HTTPException(status_code=400, detail="Imagem de notícia inválida.") from exc
    except httpx.HTTPError as exc:
        logger.warning("News image upstream failed: %s", exc)
        raise HTTPException(status_code=502, detail="Imagem de notícia indisponível.") from exc
    return Response(
        content=data,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@router.post("/translate", response_model=TranslateNewsResponse)
async def translate_news(
    payload: TranslateNewsRequest,
    db: AsyncSession = Depends(get_db),
) -> TranslateNewsResponse:
    try:
        return await translate_news_article(payload, db=db)
    except TranslationUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
