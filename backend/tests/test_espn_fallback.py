"""Testes do host ESPN: site.web.api como principal, um fallback e cache stale."""

import json

import httpx
import pytest

from app.core.cache import cache_store
from app.services import espn_client as espn_module
from app.services.espn_client import ESPNClient

SCOREBOARD = {
    "season": {"year": 2026, "type": 2},
    "week": {"number": 14},
    "events": [],
}

WEB_HOST = "site.web.api.espn.com"
API_HOST = "site.api.espn.com"
PRIMARY_URLS = [
    f"{espn_module.SITE_API_BASE}/scoreboard",
    f"{espn_module.SITE_API_BASE}/summary",
    f"{espn_module.SITE_API_BASE}/news",
    f"{espn_module.SITE_API_BASE}/teams/12",
    f"{espn_module.SITE_API_BASE}/teams/12/schedule",
    f"{espn_module.SITE_API_BASE}/teams/12/roster",
    f"{espn_module.SITE_API_BASE}/teams/12/statistics",
    espn_module.STANDINGS_API_URL,
]


@pytest.mark.asyncio
@pytest.mark.parametrize("url", PRIMARY_URLS)
async def test_primary_host_is_web_api(url: str) -> None:
    seen: list[httpx.URL] = []

    def _transport(request: httpx.Request) -> httpx.Response:
        seen.append(request.url)
        return httpx.Response(200, text=json.dumps({"ok": True}))

    client = ESPNClient(transport=httpx.MockTransport(_transport))
    data = await client._get_json(url, params={"lang": "pt", "region": "br"})

    assert data == {"ok": True}
    assert seen[0].host == WEB_HOST
    assert len(seen) == 1
    assert "site.api.espn.com" not in url


@pytest.mark.asyncio
async def test_scoreboard_requests_web_api_with_browser_headers() -> None:
    seen: list[httpx.Request] = []

    def _transport(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, text=json.dumps(SCOREBOARD))

    cache_store.clear()
    client = ESPNClient(transport=httpx.MockTransport(_transport))
    result = await client.get_scoreboard()

    assert result.week == 14
    assert [request.url.host for request in seen] == [WEB_HOST]
    assert seen[0].url.params["lang"] == "pt"
    assert seen[0].url.params["region"] == "br"
    assert seen[0].headers["User-Agent"].startswith("Mozilla/5.0")


@pytest.mark.asyncio
@pytest.mark.parametrize("status", [403, 429, 500, 502, 503, 504])
async def test_falls_back_once_to_other_host_keeping_path_and_params(status: int) -> None:
    seen: list[httpx.Request] = []

    def _transport(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.url.host == WEB_HOST:
            return httpx.Response(status, text="nope")
        return httpx.Response(200, text=json.dumps(SCOREBOARD))

    cache_store.clear()
    client = ESPNClient(transport=httpx.MockTransport(_transport))
    result = await client.get_scoreboard()

    assert result.week == 14
    assert [request.url.host for request in seen] == [WEB_HOST, API_HOST]
    assert seen[0].url.path == seen[1].url.path
    assert seen[0].url.params["lang"] == seen[1].url.params["lang"] == "pt"
    assert seen[0].url.params["region"] == seen[1].url.params["region"] == "br"


@pytest.mark.asyncio
async def test_falls_back_once_on_network_error() -> None:
    seen: list[str] = []

    def _transport(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.host)
        if request.url.host == WEB_HOST:
            raise httpx.ConnectError("connection refused")
        return httpx.Response(200, text=json.dumps(SCOREBOARD))

    cache_store.clear()
    client = ESPNClient(transport=httpx.MockTransport(_transport))
    result = await client.get_scoreboard()

    assert result.week == 14
    assert seen == [WEB_HOST, API_HOST]


@pytest.mark.asyncio
async def test_serves_stale_when_both_hosts_fail() -> None:
    calls: list[str] = []
    blocked = {"value": False}

    def _transport(request: httpx.Request) -> httpx.Response:
        if blocked["value"]:
            calls.append(request.url.host)
            return httpx.Response(403, text="Forbidden")
        return httpx.Response(200, text=json.dumps(SCOREBOARD))

    client = ESPNClient(transport=httpx.MockTransport(_transport))
    cache_store.clear()
    first = await client.get_scoreboard()

    blocked["value"] = True
    cache_store.clear()
    second = await client.get_scoreboard()

    assert second.week == first.week == 14
    assert calls == [WEB_HOST, API_HOST]


@pytest.mark.asyncio
async def test_does_not_serve_stale_older_than_24h(monkeypatch: pytest.MonkeyPatch) -> None:
    now = {"t": 1_000.0}
    monkeypatch.setattr(espn_module, "_stale_clock", lambda: now["t"])
    blocked = {"value": False}

    def _transport(request: httpx.Request) -> httpx.Response:
        if blocked["value"]:
            return httpx.Response(403, text="Forbidden")
        return httpx.Response(200, text=json.dumps(SCOREBOARD))

    client = ESPNClient(transport=httpx.MockTransport(_transport))
    cache_store.clear()
    await client.get_scoreboard()

    blocked["value"] = True
    cache_store.clear()
    now["t"] += espn_module.STALE_MAX_AGE_SECONDS + 1
    with pytest.raises(httpx.HTTPStatusError):
        await client.get_scoreboard()


@pytest.mark.asyncio
async def test_raises_when_both_hosts_fail_and_there_is_no_cache() -> None:
    calls: list[str] = []

    def _transport(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.host)
        return httpx.Response(403, text="Forbidden")

    cache_store.clear()
    client = ESPNClient(transport=httpx.MockTransport(_transport))
    with pytest.raises(httpx.HTTPStatusError):
        await client.get_scoreboard()

    assert calls == [WEB_HOST, API_HOST]
    assert espn_module._upstream_in_cooldown()


@pytest.mark.asyncio
async def test_site_api_url_falls_back_to_web_api() -> None:
    seen: list[str] = []

    def _transport(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.host)
        if request.url.host == API_HOST:
            return httpx.Response(403, text="Forbidden")
        return httpx.Response(200, text=json.dumps({"ok": True}))

    client = ESPNClient(transport=httpx.MockTransport(_transport))
    url = f"https://{API_HOST}/apis/site/v2/sports/football/nfl/scoreboard"
    data = await client._get_json(url, params={"week": "14"})

    assert data == {"ok": True}
    assert seen == [API_HOST, WEB_HOST]


@pytest.mark.asyncio
async def test_does_not_try_other_hosts_on_404() -> None:
    calls = {"n": 0}

    def _transport(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(404, text="Not Found")

    client = ESPNClient(transport=httpx.MockTransport(_transport))
    with pytest.raises(httpx.HTTPStatusError):
        await client._get_json(f"{espn_module.SITE_API_BASE}/summary", params={"event": "1"})
    assert calls["n"] == 1
