"""Testes do fallback da ESPN: headers de navegador, host alternativo e último cache válido."""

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


@pytest.mark.asyncio
async def test_falls_back_to_web_host_when_primary_returns_403() -> None:
    seen: list[httpx.Request] = []

    def _transport(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.url.host == "site.api.espn.com":
            return httpx.Response(403, text="Forbidden")
        return httpx.Response(200, text=json.dumps(SCOREBOARD))

    cache_store.clear()
    client = ESPNClient(transport=httpx.MockTransport(_transport))
    result = await client.get_scoreboard()

    assert result.week == 14
    assert [r.url.host for r in seen] == ["site.api.espn.com", "site.web.api.espn.com"]
    assert seen[0].url.params["lang"] == "pt"
    assert seen[0].headers["User-Agent"].startswith("Mozilla/5.0")
    assert "pt-BR" in seen[0].headers["Accept-Language"]


@pytest.mark.asyncio
async def test_drops_lang_region_when_both_hosts_block_localized_request() -> None:
    def _transport(request: httpx.Request) -> httpx.Response:
        if "lang" in request.url.params:
            return httpx.Response(403, text="Forbidden")
        return httpx.Response(200, text=json.dumps(SCOREBOARD))

    cache_store.clear()
    client = ESPNClient(transport=httpx.MockTransport(_transport))
    result = await client.get_scoreboard()

    assert result.season == 2026


@pytest.mark.asyncio
async def test_serves_last_good_response_when_espn_blocks_everything() -> None:
    blocked = {"value": False}

    def _transport(request: httpx.Request) -> httpx.Response:
        if blocked["value"]:
            return httpx.Response(403, text="Forbidden")
        return httpx.Response(200, text=json.dumps(SCOREBOARD))

    client = ESPNClient(transport=httpx.MockTransport(_transport))
    cache_store.clear()
    first = await client.get_scoreboard()

    blocked["value"] = True
    cache_store.clear()  # simula o TTL expirado
    second = await client.get_scoreboard()

    assert second.week == first.week == 14


@pytest.mark.asyncio
async def test_raises_when_espn_blocks_and_there_is_no_cache() -> None:
    calls = {"n": 0}

    def _transport(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(403, text="Forbidden")

    cache_store.clear()
    client = ESPNClient(transport=httpx.MockTransport(_transport))
    with pytest.raises(httpx.HTTPStatusError):
        await client.get_scoreboard()
    # host original + alternativo, com e sem lang/region
    assert calls["n"] == 4
    assert espn_module._upstream_in_cooldown()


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
