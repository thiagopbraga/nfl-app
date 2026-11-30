"""Agregador concorrente de feeds RSS da NFL (Brasil PT-BR e EUA EN)."""

import asyncio
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import hashlib
import html
import re
from typing import Any

import feedparser
import httpx

from app.schemas.nfl import NewsItem, TeamMeta

RSS_FEEDS: list[dict[str, str]] = [
    {
        "source": "ge (Globo)",
        "language": "pt",
        "url": "https://ge.globo.com/rss/ge/futebol-americano/",
    },
    {
        "source": "ESPN Brasil (RSS)",
        "language": "pt",
        "url": "https://www.espn.com.br/espn/rss/nfl/news",
    },
    {
        "source": "ESPN NFL (RSS)",
        "language": "en",
        "url": "https://www.espn.com/espn/rss/nfl/news",
    },
    {
        "source": "ProFootballRumors",
        "language": "en",
        "url": "https://www.profootballrumors.com/feed",
    },
]

HTML_TAG_RE = re.compile(r"<[^>]+>")


BRT_TZ = timezone(timedelta(hours=-3))


def _clean_html(text: str | None) -> str:
    if not text:
        return ""
    unescaped = html.unescape(text)
    cleaned = HTML_TAG_RE.sub(" ", unescaped)
    return re.sub(r"\s+", " ", html.unescape(cleaned)).strip()


def _parse_published_iso(entry: Any) -> str:
    for key in ("published", "updated"):
        raw = entry.get(key)
        if not raw:
            continue
        raw_str = str(raw).strip()
        try:
            dt = parsedate_to_datetime(raw_str)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=BRT_TZ)
            return dt.astimezone(timezone.utc).isoformat()
        except Exception:
            pass
        try:
            dt = datetime.fromisoformat(raw_str.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=BRT_TZ)
            return dt.astimezone(timezone.utc).isoformat()
        except Exception:
            pass
    return ""


def detect_team_abbrs(text: str, teams: list[TeamMeta]) -> list[str]:
    """Detecta menções a nomes ou apelidos das 32 franquias no texto."""
    lower = text.lower()
    matched: list[str] = []
    for team in teams:
        short = team.short_name.lower()
        full = team.name.lower()
        if full in lower or re.search(rf"\b{re.escape(short)}\b", lower):
            matched.append(team.abbr)
    return matched


def parse_rss_content(
    xml_content: str,
    source: str,
    language: str,
    teams: list[TeamMeta],
) -> list[NewsItem]:
    """Faz parsing de um feed RSS XML para lista normalizada de NewsItem."""
    parsed = feedparser.parse(xml_content)
    items: list[NewsItem] = []

    for entry in parsed.entries[:20]:
        title = _clean_html(entry.get("title"))
        link = str(entry.get("link") or "").strip()
        if not title or not link:
            continue

        description = _clean_html(entry.get("summary") or entry.get("description") or "")
        if len(description) > 280:
            description = description[:277].rstrip() + "..."

        image_url: str | None = None
        media = entry.get("media_content") or entry.get("media_thumbnail") or []
        if isinstance(media, list) and media:
            image_url = media[0].get("url")
        if not image_url:
            for enc in entry.get("enclosures") or []:
                if str(enc.get("type", "")).startswith("image"):
                    image_url = enc.get("href") or enc.get("url")
                    break

        digest = hashlib.sha1(f"{source}:{link}".encode("utf-8")).hexdigest()[:12]
        team_abbrs = detect_team_abbrs(f"{title} {description}", teams)

        items.append(
            NewsItem(
                id=f"rss-{digest}",
                title=title,
                description=description,
                url=link,
                image_url=image_url,
                published_at=_parse_published_iso(entry),
                source=source,
                language=language,
                team_abbrs=team_abbrs,
            )
        )

    return items


async def _fetch_single_feed(
    client: httpx.AsyncClient,
    feed_cfg: dict[str, str],
    teams: list[TeamMeta],
) -> list[NewsItem]:
    try:
        response = await client.get(feed_cfg["url"])
        response.raise_for_status()
        return parse_rss_content(
            xml_content=response.text,
            source=feed_cfg["source"],
            language=feed_cfg["language"],
            teams=teams,
        )
    except Exception:
        return []


async def fetch_rss_news(
    teams: list[TeamMeta],
    lang: str = "pt-BR",
    include_en: bool = True,
    transport: httpx.AsyncBaseTransport | None = None,
) -> list[NewsItem]:
    """Busca feeds RSS em paralelo respeitando idioma selecionado."""
    is_pt = lang.lower().startswith("pt")
    selected_feeds = [
        f
        for f in RSS_FEEDS
        if (f["language"] == "pt" and is_pt) or (f["language"] == "en" and (not is_pt or include_en))
    ]
    if not selected_feeds:
        return []

    headers = {
        "User-Agent": "GridironHub/0.1 (+https://github.com/thiagopbraga/nfl-app)",
        "Accept": "application/rss+xml, application/xml, text/xml, */*",
    }
    async with httpx.AsyncClient(
        timeout=6.0,
        follow_redirects=True,
        headers=headers,
        transport=transport,
    ) as client:
        batches = await asyncio.gather(
            *(_fetch_single_feed(client, cfg, teams) for cfg in selected_feeds)
        )

    items: list[NewsItem] = []
    for batch in batches:
        items.extend(batch)
    return items
