"""Testes automatizados da API v1 e do serviço de transmissões."""

import json
from typing import Any

from fastapi.testclient import TestClient
import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.v1 import games as games_router
from app.api.v1 import news as news_router
from app.api.v1 import teams as teams_router
from app.core.cache import cache_store
from app.core.database import Base
from app.main import app
from app.schemas.nfl import TranslateNewsRequest
from app.services.broadcast_service import resolve_broadcasts
from app.services.espn_client import ESPNClient, load_teams_meta
from app.services.rss_service import parse_rss_content
from app.services.translator_service import translate_news_article

MOCK_SCOREBOARD: dict[str, Any] = {
    "season": {"year": 2026, "type": 2},
    "week": {"number": 12},
    "leagues": [
        {
            "calendar": [
                {
                    "value": "2",
                    "entries": [
                        {"value": "11", "label": "Week 11"},
                        {"value": "12", "label": "Week 12"},
                    ],
                }
            ]
        }
    ],
    "events": [
        {
            "id": "401772001",
            "date": "2026-11-27T01:15Z",
            "name": "Buffalo Bills at Kansas City Chiefs",
            "shortName": "BUF @ KC",
            "season": {"year": 2026, "type": 2},
            "week": {"number": 12},
            "competitions": [
                {
                    "venue": {"fullName": "Arrowhead Stadium", "address": {"city": "Kansas City"}},
                    "status": {"period": 4, "displayClock": "0:00", "type": {"state": "post", "shortDetail": "Final"}},
                    "broadcasts": [{"names": ["NBC"]}],
                    "competitors": [
                        {
                            "homeAway": "home",
                            "score": "27",
                            "winner": True,
                            "records": [{"summary": "9-2"}],
                            "team": {"id": "12", "abbreviation": "KC", "displayName": "Kansas City Chiefs"},
                        },
                        {
                            "homeAway": "away",
                            "score": "24",
                            "winner": False,
                            "records": [{"summary": "8-3"}],
                            "team": {"id": "2", "abbreviation": "BUF", "displayName": "Buffalo Bills"},
                        },
                    ],
                }
            ],
        }
    ],
}

MOCK_SUMMARY: dict[str, Any] = {
    "header": {
        "id": "401772001",
        "season": {"year": 2026, "type": 2},
        "week": 12,
        "competitions": [
            {
                "date": "2026-11-27T01:15Z",
                "status": {"period": 4, "displayClock": "0:00", "type": {"state": "post", "shortDetail": "Final"}},
                "broadcasts": [{"names": ["NBC"]}],
                "competitors": [
                    {
                        "homeAway": "home",
                        "score": "27",
                        "winner": True,
                        "linescores": [{"displayValue": "7"}, {"displayValue": "10"}, {"displayValue": "3"}, {"displayValue": "7"}],
                        "team": {"id": "12", "abbreviation": "KC", "displayName": "Kansas City Chiefs"},
                    },
                    {
                        "homeAway": "away",
                        "score": "24",
                        "winner": False,
                        "linescores": [{"displayValue": "7"}, {"displayValue": "7"}, {"displayValue": "7"}, {"displayValue": "3"}],
                        "team": {"id": "2", "abbreviation": "BUF", "displayName": "Buffalo Bills"},
                    },
                ],
            }
        ],
    },
    "gameInfo": {"venue": {"fullName": "Arrowhead Stadium", "address": {"city": "Kansas City"}}},
    "boxscore": {
        "teams": [
            {
                "homeAway": "away",
                "team": {"abbreviation": "BUF"},
                "statistics": [{"name": "totalYards", "displayValue": "368"}],
            },
            {
                "homeAway": "home",
                "team": {"abbreviation": "KC"},
                "statistics": [{"name": "totalYards", "displayValue": "402"}],
            },
        ]
    },
    "leaders": [],
    "scoringPlays": [
        {
            "period": {"number": 1},
            "clock": {"displayValue": "08:10"},
            "team": {"abbreviation": "KC"},
            "type": {"text": "Passing Touchdown"},
            "text": "Mahomes 15 yd pass to Kelce",
            "awayScore": 0,
            "homeScore": 7,
        }
    ],
}

MOCK_NEWS_PT: dict[str, Any] = {
    "articles": [
        {
            "id": "pt-1",
            "headline": "Chiefs vencem Bills em jogo emocionante",
            "description": "Resumo da rodada na NFL.",
            "published": "2026-11-27T10:00:00Z",
            "links": {"web": {"href": "https://www.espn.com.br/nfl/artigo/1"}},
            "categories": [{"type": "team", "teamId": "12"}],
        }
    ]
}


def _mock_transport(request: httpx.Request) -> httpx.Response:
    url = str(request.url)
    if "scoreboard" in url:
        return httpx.Response(200, text=json.dumps(MOCK_SCOREBOARD))
    if "summary" in url:
        return httpx.Response(200, text=json.dumps(MOCK_SUMMARY))
    if "/teams/12/schedule" in url:
        return httpx.Response(
            200,
            text=json.dumps(
                {
                    "events": [
                        {
                            "id": "401772001",
                            "date": "2026-11-27T01:15Z",
                            "week": {"number": 12},
                            "seasonType": {"type": 2},
                            "competitions": [
                                {
                                    "status": {"type": {"state": "post", "shortDetail": "Final"}},
                                    "competitors": [
                                        {"homeAway": "home", "score": "27", "team": {"abbreviation": "KC"}},
                                        {"homeAway": "away", "score": "24", "team": {"abbreviation": "BUF"}},
                                    ],
                                }
                            ],
                        }
                    ]
                }
            ),
        )
    if "/teams/12/roster" in url:
        return httpx.Response(
            200,
            text=json.dumps(
                {
                    "athletes": [
                        {
                            "position": "offense",
                            "items": [
                                {
                                    "id": "3139477",
                                    "fullName": "Patrick Mahomes",
                                    "jersey": "15",
                                    "position": {"abbreviation": "QB"},
                                    "age": 31,
                                    "displayHeight": "6' 2\"",
                                    "displayWeight": "225 lbs",
                                    "experience": {"years": 10},
                                    "status": {"name": "Active"},
                                    "injuries": [
                                        {"status": "Questionable", "shortComment": "Ankle limited", "date": "2026-11-26"}
                                    ],
                                }
                            ],
                        }
                    ]
                }
            ),
        )
    if "/teams/12/statistics" in url:
        return httpx.Response(
            200,
            text=json.dumps(
                {
                    "results": {
                        "stats": {
                            "categories": [
                                {
                                    "stats": [
                                        {
                                            "name": "totalPointsPerGame",
                                            "displayName": "Points Per Game",
                                            "displayValue": "28.4",
                                            "rankDisplayValue": "3rd",
                                        }
                                    ]
                                }
                            ]
                        }
                    }
                }
            ),
        )
    if "/teams/12" in url:
        return httpx.Response(
            200,
            text=json.dumps(
                {
                    "team": {
                        "standingSummary": "1st in AFC West",
                        "record": {"items": [{"summary": "9-2"}]},
                    }
                }
            ),
        )
    if "news" in url and "rss" not in url:
        return httpx.Response(200, text=json.dumps(MOCK_NEWS_PT))
    if "standings" in url:
        return httpx.Response(200, text=json.dumps({"children": []}))
    return httpx.Response(404, text=json.dumps({"error": "not found"}))


def _mock_espn_client() -> ESPNClient:
    return ESPNClient(transport=httpx.MockTransport(_mock_transport))


def test_health_endpoint() -> None:
    with TestClient(app) as client:
        res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_teams_returns_all_32_franchises() -> None:
    cache_store.clear()
    app.dependency_overrides[teams_router.get_espn_client] = _mock_espn_client
    with TestClient(app) as client:
        res = client.get("/api/v1/teams")
    app.dependency_overrides.clear()
    assert res.status_code == 200
    teams = res.json()["teams"]
    assert len(teams) == 32
    assert any(t["abbr"] == "KC" for t in teams)


def test_broadcast_service_br_and_us() -> None:
    primetime_event = {
        "id": "999",
        "date": "2026-11-27T01:15Z",
        "competitions": [{"broadcasts": [{"names": ["NBC"]}], "venue": {"address": {"country": "USA"}}}],
    }
    br_options = resolve_broadcasts(primetime_event, region="BR", lang="pt-BR")
    us_options = resolve_broadcasts(primetime_event, region="US", lang="en-US")
    assert any("DAZN" in b.name for b in br_options)
    assert any("ESPN / Disney+" in b.name for b in br_options)
    assert [b.name for b in us_options] == ["NBC"]

    sunday_event = {
        "id": "1000",
        "date": "2026-11-29T18:00Z",
        "competitions": [{"broadcasts": [{"names": ["CBS"]}], "venue": {"address": {"country": "USA"}}}],
    }
    br_sunday = resolve_broadcasts(sunday_event, region="BR", lang="pt-BR")
    assert any("SporTV" in b.name for b in br_sunday)


def test_games_and_detail_endpoints() -> None:
    cache_store.clear()
    app.dependency_overrides[games_router.get_espn_client] = _mock_espn_client
    with TestClient(app) as client:
        res_list = client.get("/api/v1/games?region=BR")
        res_detail = client.get("/api/v1/games/401772001?region=BR")
    app.dependency_overrides.clear()

    assert res_list.status_code == 200
    games_data = res_list.json()
    assert len(games_data["games"]) == 1
    assert games_data["games"][0]["home"]["team_abbr"] == "KC"

    assert res_detail.status_code == 200
    detail = res_detail.json()
    assert len(detail["linescores"]) == 4
    assert detail["team_stats"][0]["home_value"] == "402"
    assert len(detail["scoring_plays"]) == 1


def test_news_endpoint() -> None:
    cache_store.clear()
    app.dependency_overrides[news_router.get_espn_client] = _mock_espn_client
    with TestClient(app) as client:
        res = client.get("/api/v1/news?lang=pt-BR&team=KC&include_en=false")
    app.dependency_overrides.clear()

    assert res.status_code == 200
    items = res.json()["items"]
    assert len(items) == 1
    assert "KC" in items[0]["team_abbrs"]


def test_team_detail_and_ics_exports() -> None:
    cache_store.clear()
    app.dependency_overrides[teams_router.get_espn_client] = _mock_espn_client
    app.dependency_overrides[games_router.get_espn_client] = _mock_espn_client
    with TestClient(app) as client:
        res_team = client.get("/api/v1/teams/KC")
        res_team_ics = client.get("/api/v1/teams/KC/schedule.ics?lang=pt-BR")
        res_game_ics = client.get("/api/v1/games/401772001/calendar.ics?lang=pt-BR")
    app.dependency_overrides.clear()

    assert res_team.status_code == 200
    data = res_team.json()
    assert data["team"]["abbr"] == "KC"
    assert len(data["roster"]) == 1
    assert data["roster"][0]["name"] == "Patrick Mahomes"
    assert len(data["injuries"]) == 1
    assert len(data["stats"]) == 1

    assert res_team_ics.status_code == 200
    assert "BEGIN:VCALENDAR" in res_team_ics.text
    assert "NFL Semana 12" in res_team_ics.text

    assert res_game_ics.status_code == 200
    assert "BEGIN:VCALENDAR" in res_game_ics.text
    assert "BUF @ KC" in res_game_ics.text


def test_rss_parser_detects_teams() -> None:
    xml = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>NFL</title>
    <item>
      <title>Chiefs and Bills battle for AFC top seed</title>
      <link>https://example.com/nfl/1</link>
      <description>&lt;p&gt;Patrick Mahomes leads Kansas City.&lt;/p&gt;</description>
      <pubDate>Thu, 26 Nov 2026 12:00:00 GMT</pubDate>
    </item>
    </channel></rss>"""
    items = parse_rss_content(xml, source="TestRSS", language="en", teams=load_teams_meta())
    assert len(items) == 1
    assert "KC" in items[0].team_abbrs
    assert "BUF" in items[0].team_abbrs


@pytest.mark.asyncio
async def test_news_translation_and_sqlite_cache() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    def _gtx_mock(request: httpx.Request) -> httpx.Response:
        q = request.url.params.get("q", "")
        translated = "Chiefs vencem Bills na prorrogação" if "Chiefs" in q else "Resumo da vitória."
        return httpx.Response(200, text=json.dumps([[[translated, q, None, None]]]))

    req = TranslateNewsRequest(
        article_id="art-test-1",
        title="Chiefs beat Bills in overtime",
        description="Summary of the win.",
    )
    async with session_factory() as db:
        first = await translate_news_article(req, db=db, transport=httpx.MockTransport(_gtx_mock))
        second = await translate_news_article(req, db=db, transport=httpx.MockTransport(_gtx_mock))

    await engine.dispose()
    assert first.cached is False
    assert first.provider == "google-gtx"
    assert "Chiefs vencem" in first.translated_title
    assert second.cached is True
    assert second.translated_title == first.translated_title
