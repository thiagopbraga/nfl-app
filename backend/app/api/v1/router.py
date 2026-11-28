"""Agregador de rotas da API v1."""

from fastapi import APIRouter

from app.api.v1 import games, glossary, history, news, push, standings, teams

api_router = APIRouter()


@api_router.get("/health", tags=["Health"])
async def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "gridiron-hub-api"}


api_router.include_router(games.router)
api_router.include_router(teams.router)
api_router.include_router(standings.router)
api_router.include_router(history.router)
api_router.include_router(news.router)
api_router.include_router(glossary.router)
api_router.include_router(push.router)
