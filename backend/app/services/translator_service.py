"""Serviço de tradução e resumo EN -> PT-BR com cache persistente em SQLite."""

import json
import re
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.entities import NewsTranslationCache
from app.schemas.nfl import TranslateNewsRequest, TranslateNewsResponse


class TranslationUnavailableError(RuntimeError):
    """Lançada quando nenhum provedor de tradução está acessível no momento."""


def _build_key_points(summary_pt: str, translated_title: str) -> list[str]:
    sentences = [
        s.strip()
        for s in re.split(r"(?<=[.!?])\s+", summary_pt.strip())
        if len(s.strip()) > 12
    ]
    if sentences:
        return sentences[:3]
    return [translated_title]


async def _translate_with_gemini(
    req: TranslateNewsRequest,
    api_key: str,
    transport: httpx.AsyncBaseTransport | None = None,
) -> tuple[str, str, list[str], str]:
    prompt = (
        "Traduza e resuma esta notícia da NFL do inglês para Português do Brasil (PT-BR). "
        "Mantenha termos consagrados da NFL em inglês quando natural (Touchdown, Quarterback, Playoffs, Draft, Wide Receiver). "
        "Responda SOMENTE em JSON válido no formato: "
        '{"translated_title": "...", "summary_pt": "...", "key_points": ["...", "..."]}.\n\n'
        f"Título: {req.title}\n"
        f"Descrição: {req.description}"
    )
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.5-flash:generateContent?key={api_key}"
    )
    payload: dict[str, Any] = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }
    async with httpx.AsyncClient(timeout=12.0, transport=transport) as client:
        res = await client.post(url, json=payload)
        res.raise_for_status()
        data = res.json()

    text = (
        data.get("candidates", [{}])[0]
        .get("content", {})
        .get("parts", [{}])[0]
        .get("text", "")
    )
    parsed = json.loads(text)
    translated_title = str(parsed.get("translated_title") or req.title).strip()
    summary_pt = str(parsed.get("summary_pt") or req.description or translated_title).strip()
    key_points = [str(k).strip() for k in (parsed.get("key_points") or []) if str(k).strip()][:3]
    if not key_points:
        key_points = _build_key_points(summary_pt, translated_title)
    return translated_title, summary_pt, key_points, "gemini-2.5-flash"


async def _gtx_translate_text(
    text: str,
    client: httpx.AsyncClient,
) -> str:
    if not text.strip():
        return ""
    res = await client.get(
        "https://translate.googleapis.com/translate_a/single",
        params={"client": "gtx", "sl": "en", "tl": "pt", "dt": "t", "q": text},
    )
    res.raise_for_status()
    data = res.json()
    segments = data[0] if isinstance(data, list) and data else []
    return "".join(str(seg[0]) for seg in segments if isinstance(seg, list) and seg and seg[0]).strip()


async def _mymemory_translate_text(text: str, client: httpx.AsyncClient) -> str:
    cleaned = text.strip()
    if not cleaned:
        return ""
    snippet = cleaned[:450]
    res = await client.get(
        "https://api.mymemory.translated.net/get",
        params={"q": snippet, "langpair": "en|pt-BR"},
    )
    res.raise_for_status()
    data = res.json()
    if str(data.get("responseStatus")) != "200":
        raise RuntimeError("MyMemory returned non-200 status")
    translated = str((data.get("responseData") or {}).get("translatedText") or "").strip()
    if not translated:
        raise RuntimeError("MyMemory returned empty translation")
    return translated


async def _translate_with_mymemory(
    req: TranslateNewsRequest,
    transport: httpx.AsyncBaseTransport | None = None,
) -> tuple[str, str, list[str], str]:
    async with httpx.AsyncClient(timeout=8.0, transport=transport) as client:
        translated_title = await _mymemory_translate_text(req.title, client)
        summary_pt = (
            await _mymemory_translate_text(req.description, client)
            if req.description.strip()
            else translated_title
        )
    summary_pt = summary_pt or translated_title
    key_points = _build_key_points(summary_pt, translated_title)
    return translated_title, summary_pt, key_points, "mymemory"


async def _translate_with_gtx(
    req: TranslateNewsRequest,
    transport: httpx.AsyncBaseTransport | None = None,
) -> tuple[str, str, list[str], str]:
    async with httpx.AsyncClient(timeout=8.0, transport=transport) as client:
        translated_title = await _gtx_translate_text(req.title, client) or req.title
        summary_pt = (
            await _gtx_translate_text(req.description, client)
            if req.description.strip()
            else translated_title
        )
    summary_pt = summary_pt or translated_title
    key_points = _build_key_points(summary_pt, translated_title)
    return translated_title, summary_pt, key_points, "google-gtx"


async def translate_news_article(
    req: TranslateNewsRequest,
    db: AsyncSession,
    transport: httpx.AsyncBaseTransport | None = None,
) -> TranslateNewsResponse:
    """Traduz/resume uma notícia em inglês para PT-BR utilizando cache no SQLite."""
    cache_key = req.article_id.strip()
    existing = await db.get(NewsTranslationCache, cache_key)
    if existing is not None:
        try:
            points = json.loads(existing.key_points_json)
        except json.JSONDecodeError:
            points = []
        return TranslateNewsResponse(
            article_id=req.article_id,
            translated_title=existing.translated_title,
            summary_pt=existing.summary_pt,
            key_points=points,
            provider=existing.provider,
            cached=True,
        )

    settings = get_settings()
    translated_title = req.title
    summary_pt = req.description or req.title
    key_points: list[str] = []
    provider = "fallback-original"

    if settings.gemini_api_key.strip():
        try:
            translated_title, summary_pt, key_points, provider = await _translate_with_gemini(
                req,
                settings.gemini_api_key.strip(),
                transport=transport,
            )
        except Exception:
            provider = "fallback-original"

    if provider == "fallback-original":
        try:
            translated_title, summary_pt, key_points, provider = await _translate_with_mymemory(
                req,
                transport=transport,
            )
        except Exception:
            provider = "fallback-original"

    if provider == "fallback-original":
        try:
            translated_title, summary_pt, key_points, provider = await _translate_with_gtx(
                req,
                transport=transport,
            )
        except Exception:
            provider = "fallback-original"

    if provider == "fallback-original":
        raise TranslationUnavailableError(
            "Translation service is temporarily unavailable. Please try again later."
        )

    row = NewsTranslationCache(
        article_key=cache_key,
        original_title=req.title,
        translated_title=translated_title,
        summary_pt=summary_pt,
        key_points_json=json.dumps(key_points, ensure_ascii=False),
        provider=provider,
    )
    db.add(row)
    await db.commit()

    return TranslateNewsResponse(
        article_id=req.article_id,
        translated_title=translated_title,
        summary_pt=summary_pt,
        key_points=key_points,
        provider=provider,
        cached=False,
    )
