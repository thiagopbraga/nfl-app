"""Agregador concorrente de feeds RSS da NFL (Brasil PT-BR e EUA EN)."""

import asyncio
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import hashlib
import html
import re
from typing import Any
from urllib.parse import quote, urljoin, urlsplit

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
IMG_SRC_RE = re.compile(
    r"""<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']""",
    re.IGNORECASE,
)
# O Chrome falha com ERR_HTTP2_PROTOCOL_ERROR ao pedir as fotos direto nesse host.
PROXY_IMAGE_HOSTS = {"profootballrumors.com", "www.profootballrumors.com"}
NON_NFL_PATHS = ("/nba/", "/soccer/", "/mlb/", "/nhl/", "/wnba/", "/f1/")
ESPN_STORY_HOSTS = {"espn.com", "www.espn.com", "espn.com.br", "www.espn.com.br"}
OG_IMAGE_RE = re.compile(
    r"""<meta[^>]+(?:property|name)=["']og:image["'][^>]+content=["']([^"']+)"""
    r"""|content=["']([^"']+)["'][^>]+(?:property|name)=["']og:image["']""",
    re.IGNORECASE,
)
MAX_NEWS_IMAGE_BYTES = 4_000_000


class NewsImageError(Exception):
    """Imagem de notícia rejeitada ou indisponível para o proxy."""


BRT_TZ = timezone(timedelta(hours=-3))


def browser_safe_image_url(url: str | None) -> str | None:
    """Devolve uma URL que o navegador consegue exibir no card da notícia."""
    if not url:
        return None
    cleaned = html.unescape(str(url)).strip()
    if cleaned.startswith("//"):
        cleaned = "https:" + cleaned
    host = (urlsplit(cleaned).hostname or "").lower()
    if host in PROXY_IMAGE_HOSTS:
        return "/api/v1/news/image?src=" + quote(cleaned, safe="")
    if cleaned.startswith(("http://", "https://")):
        return cleaned
    return None


def _candidate_image_urls(entry: Any) -> list[str]:
    found: list[str] = []
    media = entry.get("media_content") or entry.get("media_thumbnail") or []
    if isinstance(media, dict):
        media = [media]
    if isinstance(media, list):
        for item in media:
            if isinstance(item, dict) and item.get("url"):
                found.append(str(item["url"]))
    for enc in entry.get("enclosures") or []:
        if not isinstance(enc, dict):
            continue
        if str(enc.get("type", "")).startswith("image"):
            href = enc.get("href") or enc.get("url")
            if href:
                found.append(str(href))

    blobs: list[str] = []
    content = entry.get("content")
    if isinstance(content, list):
        for block in content:
            if isinstance(block, dict) and block.get("value"):
                blobs.append(str(block["value"]))
    for key in ("summary", "description"):
        raw = entry.get(key)
        if raw:
            blobs.append(str(raw))

    link = str(entry.get("link") or "")
    for blob in blobs:
        match = IMG_SRC_RE.search(blob)
        if not match:
            continue
        src = html.unescape(match.group(1)).strip()
        if src.startswith("//"):
            src = "https:" + src
        elif src.startswith("/") and link:
            src = urljoin(link, src)
        found.append(src)
    return found


def _extract_entry_image(entry: Any) -> str | None:
    for raw in _candidate_image_urls(entry):
        safe = browser_safe_image_url(raw)
        if safe:
            return safe
    return None


def _sniff_image_media_type(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    if len(data) >= 12 and data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _assert_allowlisted_image_url(url: str) -> None:
    parsed = urlsplit(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme not in {"http", "https"} or host not in PROXY_IMAGE_HOSTS:
        raise NewsImageError("image host is not allowlisted")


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
        lowered_link = link.lower()
        if any(part in lowered_link for part in NON_NFL_PATHS):
            continue

        description = _clean_html(entry.get("summary") or entry.get("description") or "")
        if len(description) > 280:
            description = description[:277].rstrip() + "..."

        image_url = _extract_entry_image(entry)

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


async def fetch_allowlisted_news_image(
    url: str,
    transport: httpx.AsyncBaseTransport | None = None,
) -> tuple[bytes, str]:
    """Baixa uma foto de notícia só de hosts permitidos e devolve os bytes."""
    current = url.strip()
    async with httpx.AsyncClient(
        timeout=8.0,
        follow_redirects=False,
        transport=transport,
        headers={
            "User-Agent": "GridironHub/0.1 (+https://github.com/thiagopbraga/nfl-app)",
            "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        },
    ) as client:
        for _ in range(4):
            _assert_allowlisted_image_url(current)
            response = await client.get(current)
            if response.status_code in {301, 302, 303, 307, 308}:
                location = response.headers.get("location")
                if not location:
                    raise NewsImageError("redirect without location")
                current = urljoin(current, location)
                continue
            if response.status_code >= 400:
                raise NewsImageError(f"upstream status {response.status_code}")
            data = response.content
            if not data or len(data) > MAX_NEWS_IMAGE_BYTES:
                raise NewsImageError("unexpected image size")
            media = response.headers.get("content-type", "").split(";")[0].strip().lower()
            if not media.startswith("image/"):
                sniffed = _sniff_image_media_type(data)
                media = sniffed or ""
            if not media.startswith("image/"):
                raise NewsImageError("upstream body is not an image")
            return data, media
    raise NewsImageError("too many redirects")


async def enrich_missing_news_images(
    items: list[NewsItem],
    transport: httpx.AsyncBaseTransport | None = None,
) -> None:
    """Busca og:image das matérias da ESPN cujo RSS não traz foto."""

    async def _fill(client: httpx.AsyncClient, item: NewsItem) -> None:
        if item.image_url:
            return
        host = (urlsplit(item.url).hostname or "").lower()
        if host not in ESPN_STORY_HOSTS or "/nfl/" not in item.url.lower():
            return
        try:
            response = await client.get(item.url)
            response.raise_for_status()
        except httpx.HTTPError:
            return
        match = OG_IMAGE_RE.search(response.text[:120_000])
        if not match:
            return
        raw = html.unescape(match.group(1) or match.group(2) or "")
        item.image_url = browser_safe_image_url(raw)

    pending = [item for item in items if not item.image_url]
    if not pending:
        return
    headers = {
        "User-Agent": "GridironHub/0.1 (+https://github.com/thiagopbraga/nfl-app)",
        "Accept": "text/html",
    }
    async with httpx.AsyncClient(
        timeout=6.0,
        follow_redirects=True,
        headers=headers,
        transport=transport,
    ) as client:
        await asyncio.gather(*(_fill(client, item) for item in pending))
