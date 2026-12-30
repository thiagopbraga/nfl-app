"""Testes automatizados da API v1 e do serviço de transmissões."""

import asyncio
import copy
from datetime import datetime, timezone
import json
from typing import Any

from fastapi.testclient import TestClient
import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.v1 import brazil as brazil_router
from app.api.v1 import games as games_router
from app.api.v1 import news as news_router
from app.api.v1 import pickem as pickem_router
from app.api.v1 import push as push_router
from app.api.v1 import standings as standings_router
from app.api.v1 import teams as teams_router
from app.core.cache import cache_store
from app.core.config import Settings, get_settings
from app.core.database import AsyncSessionLocal, Base
from app.main import app
from app.models.entities import HistoricalGame, PushSubscription, User, UserPick
from app.schemas.nfl import StandingsDivision, StandingsResponse, StandingsTeamEntry, TranslateNewsRequest
from app.services.broadcast_service import DATA_DIR, resolve_broadcasts
from app.services.espn_client import ESPNClient, balance_parentheses, load_teams_meta
from app.services.nflverse_service import get_head_to_head, get_super_bowls, normalize_historical_abbr
from app.services.playoff_service import build_playoff_picture
from app.services.push_worker import check_and_dispatch_alerts
from app.services.rss_service import (
    NewsImageError,
    fetch_allowlisted_news_image,
    parse_rss_content,
)
from app.services.translator_service import TranslationUnavailableError, translate_news_article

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
            "text": "Mahomes 15 yd pass to Kelce (Butker kick",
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


def _mock_pre_espn_client() -> ESPNClient:
    pre_scoreboard = copy.deepcopy(MOCK_SCOREBOARD)
    pre_scoreboard["events"][0]["date"] = "2099-12-01T01:15Z"
    pre_scoreboard["events"][0]["competitions"][0]["status"] = {
        "period": 0,
        "displayClock": "0:00",
        "type": {"state": "pre", "shortDetail": "12/1 - 8:15 PM EST"},
    }

    def _pre_transport(request: httpx.Request) -> httpx.Response:
        if "scoreboard" in str(request.url):
            return httpx.Response(200, text=json.dumps(pre_scoreboard))
        return _mock_transport(request)

    return ESPNClient(transport=httpx.MockTransport(_pre_transport))


def _mock_post_after_pick_espn_client() -> ESPNClient:
    post_scoreboard = copy.deepcopy(MOCK_SCOREBOARD)
    post_scoreboard["events"][0]["date"] = "2099-12-01T01:15Z"

    def _post_transport(request: httpx.Request) -> httpx.Response:
        if "scoreboard" in str(request.url):
            return httpx.Response(200, text=json.dumps(post_scoreboard))
        return _mock_transport(request)

    return ESPNClient(transport=httpx.MockTransport(_post_transport))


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
    assert detail["scoring_plays"][0]["text"] == "Mahomes 15 yd pass to Kelce (Butker kick)"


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


def test_historical_abbr_and_playoff_picture() -> None:
    assert normalize_historical_abbr("OAK") == "LV"
    assert normalize_historical_abbr("SD") == "LAC"
    assert normalize_historical_abbr("STL") == "LAR"
    assert normalize_historical_abbr("WAS") == "WSH"

    teams_by_conf = {"AFC": ["BUF", "BAL", "HOU", "KC", "LAC", "PIT", "DEN", "MIA", "CIN"], "NFC": ["PHI", "DET", "TB", "LAR", "MIN", "WSH", "GB", "SEA", "ATL"]}
    divisions: list[StandingsDivision] = []
    for conf, abbrs in teams_by_conf.items():
        for idx, div_name in enumerate(("East", "North", "South", "West")):
            div_entries = [
                StandingsTeamEntry(
                    abbr=abbrs[idx],
                    name=abbrs[idx],
                    logo_url="https://example.com/logo.png",
                    wins=12 - idx,
                    losses=5 + idx,
                    ties=0,
                    win_pct=round((12 - idx) / 17, 3),
                    point_diff=80 - idx * 10,
                )
            ]
            if idx == 0:
                for extra_i, extra_abbr in enumerate(abbrs[4:]):
                    div_entries.append(
                        StandingsTeamEntry(
                            abbr=extra_abbr,
                            name=extra_abbr,
                            logo_url="https://example.com/logo.png",
                            wins=10 - extra_i,
                            losses=7 + extra_i,
                            ties=0,
                            win_pct=round((10 - extra_i) / 17, 3),
                            point_diff=30 - extra_i * 15,
                        )
                    )
            divisions.append(StandingsDivision(conference=conf, division=div_name, teams=div_entries))

    picture = build_playoff_picture(StandingsResponse(season=2026, divisions=divisions))
    assert len(picture.afc.seeds) == 7
    assert picture.afc.seeds[0].seed == 1
    assert picture.afc.seeds[0].is_division_leader is True
    assert len(picture.afc.wildcard_matchups) == 3
    assert len(picture.afc.in_the_hunt) == 2

    cache_store.clear()
    app.dependency_overrides[standings_router.get_espn_client] = _mock_espn_client
    with TestClient(app) as client:
        res_pp = client.get("/api/v1/playoff-picture")
    app.dependency_overrides.clear()
    assert res_pp.status_code == 200
    assert "afc" in res_pp.json() and "nfc" in res_pp.json()


@pytest.mark.asyncio
async def test_history_super_bowls_and_h2h() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    async with session_factory() as db:
        db.add_all(
            [
                HistoricalGame(
                    game_id="2023_22_SF_KC",
                    season=2023,
                    game_type="SB",
                    week=22,
                    gameday="2024-02-11",
                    away_team="SF",
                    home_team="KC",
                    away_score=22,
                    home_score=25,
                    stadium="Allegiant Stadium",
                    overtime=True,
                ),
                HistoricalGame(
                    game_id="2022_07_KC_SF",
                    season=2022,
                    game_type="REG",
                    week=7,
                    gameday="2022-10-23",
                    away_team="KC",
                    home_team="SF",
                    away_score=44,
                    home_score=23,
                    stadium="Levi's Stadium",
                    overtime=False,
                ),
            ]
        )
        await db.commit()

        sbs = await get_super_bowls(db, limit=5)
        h2h = await get_head_to_head(db, team_a="KC", team_b="SF", years=10)

    await engine.dispose()
    assert len(sbs) == 1
    assert sbs[0].champion_abbr == "KC"
    assert h2h is not None
    assert h2h.total_games == 2
    assert h2h.team_a_wins == 2
    assert h2h.team_b_wins == 0
    assert h2h.playoff_games_count == 1


def test_glossary_and_push_endpoints() -> None:
    with TestClient(app) as client:
        res_pt = client.get("/api/v1/glossary?lang=pt-BR&category=scoring")
        res_en = client.get("/api/v1/glossary?lang=en-US&q=quarterback")
        res_vapid = client.get("/api/v1/push/vapid-public-key")
        res_sub = client.post(
            "/api/v1/push/subscribe",
            json={
                "endpoint": "https://push.example.com/sub/123",
                "keys": {"p256dh": "key1", "auth": "auth1"},
                "favorite_team": "KC",
                "locale": "pt-BR",
                "notify_kickoff": True,
                "notify_news": True,
                "notify_final": False,
            },
        )
        res_pref = client.patch(
            "/api/v1/push/preferences",
            json={
                "endpoint": "https://push.example.com/sub/123",
                "favorite_team": "PHI",
                "notify_final": True,
            },
        )
        res_del = client.delete("/api/v1/push/subscribe", params={"endpoint": "https://push.example.com/sub/123"})

    assert res_pt.status_code == 200
    assert any("Touchdown" in item["term"] for item in res_pt.json()["items"])

    assert res_en.status_code == 200
    assert len(res_en.json()["items"]) >= 1

    assert res_vapid.status_code == 200
    assert "configured" in res_vapid.json()

    assert res_sub.status_code == 200
    assert res_sub.json()["favorite_team"] == "KC"

    assert res_pref.status_code == 200
    assert res_pref.json()["favorite_team"] == "PHI"
    assert res_pref.json()["notify_final"] is True

    assert res_del.status_code == 200
    assert res_del.json()["status"] == "unsubscribed"


def test_auth_and_social_pickem_leagues() -> None:
    cache_store.clear()
    app.dependency_overrides[pickem_router.get_espn_client] = _mock_espn_client
    with TestClient(app) as client:
        # Registra 2 usuários com e-mails únicos
        r1 = client.post(
            "/api/v1/auth/register",
            json={
                "email": "alice.test@gridiron.local",
                "display_name": "Alice",
                "password": "secret123",
                "favorite_team": "KC",
                "region": "BR",
            },
        )
        if r1.status_code == 409:
            r1 = client.post("/api/v1/auth/login", json={"email": "alice.test@gridiron.local", "password": "secret123"})
        assert r1.status_code in (200, 201)
        t1 = r1.json()["access_token"]

        r2 = client.post(
            "/api/v1/auth/register",
            json={
                "email": "bob.test@gridiron.local",
                "display_name": "Bob",
                "password": "secret123",
                "favorite_team": "BUF",
                "region": "US",
            },
        )
        if r2.status_code == 409:
            r2 = client.post("/api/v1/auth/login", json={"email": "bob.test@gridiron.local", "password": "secret123"})
        assert r2.status_code in (200, 201)
        t2 = r2.json()["access_token"]

        h1 = {"Authorization": f"Bearer {t1}"}
        h2 = {"Authorization": f"Bearer {t2}"}

        me_res = client.get("/api/v1/auth/me", headers=h1)
        assert me_res.status_code == 200
        assert me_res.json()["display_name"] == "Alice"

        pref_res = client.patch("/api/v1/auth/me/preferences", headers=h1, json={"spoiler_free": True})
        assert pref_res.status_code == 200
        assert pref_res.json()["spoiler_free"] is True

        # Rejeita time inválido e permite palpites enquanto o jogo está em "pre"
        app.dependency_overrides[pickem_router.get_espn_client] = _mock_pre_espn_client
        cache_store.clear()
        bad_team = client.put(
            "/api/v1/pickem/picks",
            headers=h1,
            json={"picks": [{"game_id": "401772001", "season": 2026, "week": 12, "picked_team": "XYZ"}]},
        )
        assert bad_team.status_code == 400

        # Alice acerta KC (vencedor do mock), Bob erra escolhendo BUF
        p1 = client.put(
            "/api/v1/pickem/picks",
            headers=h1,
            json={"picks": [{"game_id": "401772001", "season": 2026, "week": 12, "picked_team": "KC"}]},
        )
        p2 = client.put(
            "/api/v1/pickem/picks",
            headers=h2,
            json={"picks": [{"game_id": "401772001", "season": 2026, "week": 12, "picked_team": "BUF"}]},
        )
        assert p1.status_code == 200 and p2.status_code == 200

        # Após kickoff / jogo finalizado ("post"), novo palpite deve ser bloqueado com 400
        app.dependency_overrides[pickem_router.get_espn_client] = _mock_post_after_pick_espn_client
        cache_store.clear()
        late_pick = client.put(
            "/api/v1/pickem/picks",
            headers=h1,
            json={"picks": [{"game_id": "401772001", "season": 2026, "week": 12, "picked_team": "KC"}]},
        )
        assert late_pick.status_code == 400

        lg = client.post("/api/v1/pickem/leagues", headers=h1, json={"name": "Bolão da Galera"})
        assert lg.status_code == 201
        league_id = lg.json()["id"]
        invite_code = lg.json()["invite_code"]

        joined = client.post("/api/v1/pickem/leagues/join", headers=h2, json={"invite_code": invite_code})
        assert joined.status_code == 200
        assert joined.json()["member_count"] >= 2

        lb = client.get(f"/api/v1/pickem/leagues/{league_id}/leaderboard?season=2026&week=12", headers=h1)
        assert lb.status_code == 200
        entries = lb.json()["entries"]
        assert entries[0]["display_name"] == "Alice"
        assert entries[0]["correct"] == 1
        assert entries[1]["display_name"] == "Bob"
        assert entries[1]["wrong"] == 1
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_push_worker_deduplication_and_status() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    async with session_factory() as db:
        db.add(
            PushSubscription(
                endpoint="https://push.example.com/worker-1",
                p256dh="p256",
                auth="auth",
                favorite_team="KC",
                locale="pt-BR",
                notify_kickoff=True,
                notify_news=True,
                notify_final=True,
            )
        )
        await db.commit()

    cache_store.clear()
    first = await check_and_dispatch_alerts(db_factory=session_factory, espn_client=_mock_espn_client())
    second = await check_and_dispatch_alerts(db_factory=session_factory, espn_client=_mock_espn_client())
    await engine.dispose()

    assert first["checked_subscriptions"] == 1
    assert first["alerts_triggered"] >= 2  # Final do jogo + notícia de KC
    assert second["alerts_triggered"] == 0  # Deduplicado em SentAlertLog

    app.dependency_overrides[push_router.get_espn_client] = _mock_espn_client
    with TestClient(app) as client:
        res_status = client.get("/api/v1/push/status")
        res_check = client.post("/api/v1/push/run-check")
    app.dependency_overrides.clear()

    assert res_status.status_code == 200
    assert "scheduler_enabled" in res_status.json()
    assert res_check.status_code == 200
    assert "checked_subscriptions" in res_check.json()


def test_brazil_spotlight_highlights_and_broadcast_curation(monkeypatch: pytest.MonkeyPatch) -> None:
    cache_store.clear()
    app.dependency_overrides[games_router.get_espn_client] = _mock_espn_client
    app.dependency_overrides[brazil_router.get_espn_client] = _mock_espn_client
    monkeypatch.setenv("ADMIN_API_KEY", "qa-admin-secret")
    get_settings.cache_clear()
    try:
        with TestClient(app) as client:
            # Spotlight brasileiro
            res_br = client.get("/api/v1/brazil-spotlight?lang=pt-BR")
            assert res_br.status_code == 200
            br_data = res_br.json()
            assert any(p["name"] == "Cairo Santos" for p in br_data["players"])
            assert len(br_data["international_highlights"]) >= 1

            # Game detail traz youtube_highlights_url para jogo finalizado
            res_detail = client.get("/api/v1/games/401772001?region=BR")
            assert res_detail.status_code == 200
            assert "youtube.com/results" in (res_detail.json()["youtube_highlights_url"] or "")

            # Curadoria sem autenticação -> 401
            unauth_put = client.put(
                "/api/v1/broadcasts/overrides/401772001",
                json={"providers": ["dazn_gamepass", "cazetv"], "custom_note": "Transmissão especial BR"},
            )
            assert unauth_put.status_code == 401

            # Usuário comum (não admin) -> 403
            reg = client.post(
                "/api/v1/auth/register",
                json={"email": "viewer.qa@gridiron.local", "display_name": "Viewer", "password": "secret123"},
            )
            if reg.status_code == 409:
                reg = client.post(
                    "/api/v1/auth/login",
                    json={"email": "viewer.qa@gridiron.local", "password": "secret123"},
                )
            viewer_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
            forbidden_put = client.put(
                "/api/v1/broadcasts/overrides/401772001",
                headers=viewer_headers,
                json={"providers": ["dazn_gamepass", "cazetv"]},
            )
            assert forbidden_put.status_code == 403

            # Admin autenticado via X-Admin-Key -> 200
            admin_headers = {"X-Admin-Key": "qa-admin-secret"}
            res_put = client.put(
                "/api/v1/broadcasts/overrides/401772001",
                headers=admin_headers,
                json={"providers": ["dazn_gamepass", "cazetv"], "custom_note": "Transmissão especial BR"},
            )
            assert res_put.status_code == 200

            res_list = client.get("/api/v1/broadcasts/overrides")
            assert res_list.status_code == 200
            assert any(ov["game_id"] == "401772001" for ov in res_list.json()["overrides"])

            res_games = client.get("/api/v1/games?region=BR")
            assert res_games.status_code == 200
            b_names = [b["name"] for b in res_games.json()["games"][0]["broadcasts"]]
            assert "CazéTV (YouTube)" in b_names

            res_del = client.delete("/api/v1/broadcasts/overrides/401772001", headers=admin_headers)
            assert res_del.status_code == 200
    finally:
        get_settings.cache_clear()
        app.dependency_overrides.clear()


def test_database_url_normalization_for_cloud() -> None:
    s1 = Settings(database_url="postgres://user:pass@host:5432/dbname")
    s2 = Settings(database_url="postgresql://user:pass@host:5432/dbname")
    s3 = Settings(database_url="sqlite+aiosqlite:///./nfl_app.db")

    assert s1.sqlalchemy_database_url == "postgresql+asyncpg://user:pass@host:5432/dbname"
    assert s2.sqlalchemy_database_url == "postgresql+asyncpg://user:pass@host:5432/dbname"
    assert s3.sqlalchemy_database_url == "sqlite+aiosqlite:///./nfl_app.db"


def test_resolve_broadcasts_us_summary_and_pt_country_eua() -> None:
    us_event = {
        "id": "401873099",
        "date": "2026-11-29T18:00Z",
        "competitions": [
            {
                "broadcasts": [{"media": {"shortName": "CBS"}}],
                "venue": {"fullName": "Empower Field at Mile High", "address": {"city": "Denver", "country": "USA"}},
            }
        ],
    }
    us_summary_channels = resolve_broadcasts(event=us_event, region="US", lang="en-US")
    assert any(b.name == "CBS" for b in us_summary_channels)

    br_event_eua = {
        "id": "401873099",
        "date": "2026-11-29T18:00Z",
        "competitions": [
            {
                "broadcasts": [{"names": ["CBS"]}],
                "venue": {"fullName": "Empower Field at Mile High", "address": {"city": "Denver", "country": "EUA"}},
            }
        ],
    }
    br_domestic_eua = resolve_broadcasts(event=br_event_eua, region="BR", lang="pt-BR")
    assert not any(b.id == "cazetv" for b in br_domestic_eua)


@pytest.mark.asyncio
async def test_roster_practice_squad_defense_and_venue_alias() -> None:
    def _custom_transport(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "scoreboard" in url:
            sb = copy.deepcopy(MOCK_SCOREBOARD)
            sb["events"][0]["competitions"][0]["venue"] = {
                "fullName": "Reliant Stadium",
                "address": {"city": "Houston", "country": "EUA"},
            }
            return httpx.Response(200, text=json.dumps(sb))
        if "/teams/34/roster" in url:
            return httpx.Response(
                200,
                text=json.dumps(
                    {
                        "athletes": [
                            {
                                "position": "practiceSquad",
                                "items": [
                                    {
                                        "id": "999",
                                        "fullName": "Ethan Downs",
                                        "jersey": "44",
                                        "position": {"abbreviation": "LB"},
                                        "experience": {"years": 0},
                                        "status": {"name": "Practice Squad"},
                                    }
                                ],
                            }
                        ]
                    }
                ),
            )
        if "/teams/34" in url:
            return httpx.Response(200, text=json.dumps({"team": {"standingSummary": "2nd in AFC South"}}))
        return httpx.Response(200, text=json.dumps({"events": [], "results": {"stats": {"categories": []}}}))

    cache_store.clear()
    client = ESPNClient(transport=httpx.MockTransport(_custom_transport))
    sb = await client.get_scoreboard(season=2026, season_type=2, week=12, region="BR", lang="pt-BR")
    assert sb.games[0].venue == "NRG Stadium"

    detail = await client.get_team_detail(abbr="HOU")
    assert detail is not None
    assert len(detail.roster) == 1
    assert detail.roster[0].unit == "defense"


@pytest.mark.asyncio
async def test_news_translation_mymemory_and_503_on_outage(monkeypatch: pytest.MonkeyPatch) -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    def _mymemory_ok(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"responseStatus": 200, "responseData": {"translatedText": "Chefe vence jogo em casa."}},
        )

    req = TranslateNewsRequest(
        article_id="art-mm-1",
        title="Chiefs win at home",
        description="Kansas City controlled the fourth quarter.",
    )
    async with session_factory() as db:
        res = await translate_news_article(req, db=db, transport=httpx.MockTransport(_mymemory_ok))
        assert res.provider == "mymemory"
        assert "Chefe vence" in res.translated_title

    def _all_fail(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, text="rate limited")

    req_fail = TranslateNewsRequest(article_id="art-fail-1", title="Headline", description="Body")
    async with session_factory() as db:
        with pytest.raises(TranslationUnavailableError):
            await translate_news_article(req_fail, db=db, transport=httpx.MockTransport(_all_fail))
    await engine.dispose()

    async def _raise_unavailable(*_args: Any, **_kwargs: Any) -> Any:
        raise TranslationUnavailableError("down")

    monkeypatch.setattr(news_router, "translate_news_article", _raise_unavailable)
    with TestClient(app) as client:
        http_res = client.post(
            "/api/v1/news/translate",
            json={"article_id": "art-503", "title": "Title", "description": "Body"},
        )
    assert http_res.status_code == 503


def test_rss_unescape_and_timezone_normalization() -> None:
    xml = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>ge</title>
    <item>
      <title>ESPN&amp;#8217;s Chiefs win big</title>
      <link>https://ge.globo.com/nfl/1</link>
      <description>&lt;p&gt;Patrick Mahomes&#8217; pass wins it.&lt;/p&gt;</description>
      <pubDate>2026-11-27T23:00:55</pubDate>
    </item>
    </channel></rss>"""
    items = parse_rss_content(xml, source="ge / Globo", language="pt", teams=load_teams_meta())
    assert len(items) == 1
    assert "’" in items[0].title
    assert "&#8217;" not in (items[0].description or "")
    assert items[0].published_at is not None and (
        items[0].published_at.endswith("Z") or items[0].published_at.endswith("+00:00")
    )


def test_validation_error_redacts_password() -> None:
    with TestClient(app) as client:
        res = client.post(
            "/api/v1/auth/register",
            json={"email": "short@test.local", "display_name": "Short", "password": "123"},
        )
    assert res.status_code == 422
    assert "123" not in res.text
    assert any(err.get("input") == "[REDACTED]" for err in res.json()["detail"])


@pytest.mark.asyncio
async def test_news_filters_out_non_nfl_soccer_articles() -> None:
    mixed_news = {
        "articles": [
            {
                "id": "pl-soccer-1",
                "headline": "Arsenal vs Manchester City na Premier League",
                "description": "Duelo pelo título inglês no Disney+.",
                "published": "2026-11-28T12:00:00Z",
                "links": {"web": {"href": "https://www.espn.com.br/disneyplus/artigo/_/id/17566839"}},
                "categories": [
                    {"type": "league", "sportId": 600, "leagueId": 23, "description": "Premier League"},
                    {"type": "team", "sportId": 600, "description": "Arsenal"},
                    {"type": "league", "sportId": 28, "leagueId": 28, "description": "NFL"},
                ],
            },
            {
                "id": "nfl-real-1",
                "headline": "Chiefs derrotam Broncos na prorrogação",
                "description": "Vitória importante na AFC West.",
                "published": "2026-11-28T13:00:00Z",
                "links": {"web": {"href": "https://www.espn.com.br/nfl/artigo/_/id/999"}},
                "categories": [{"type": "league", "sportId": 28, "leagueId": 28, "description": "NFL"}],
            },
        ]
    }

    def _news_transport(request: httpx.Request) -> httpx.Response:
        if "news" in str(request.url) and "rss" not in str(request.url):
            return httpx.Response(200, text=json.dumps(mixed_news))
        return httpx.Response(200, text="<rss version='2.0'><channel></channel></rss>")

    cache_store.clear()
    client = ESPNClient(transport=httpx.MockTransport(_news_transport))
    res = await client.get_news(lang="pt-BR", limit=20, include_en=False)
    titles = [item.title for item in res.items]
    assert "Chiefs derrotam Broncos na prorrogação" in titles
    assert not any("Premier League" in title for title in titles)


@pytest.mark.asyncio
async def test_status_detail_normalizes_overtime_final() -> None:
    ot_scoreboard = copy.deepcopy(MOCK_SCOREBOARD)
    ot_scoreboard["events"][0]["competitions"][0]["status"] = {
        "period": 5,
        "displayClock": "0:00",
        "type": {"state": "post", "shortDetail": "Final/TE"},
    }

    def _ot_transport(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text=json.dumps(ot_scoreboard))

    cache_store.clear()
    client = ESPNClient(transport=httpx.MockTransport(_ot_transport))
    sb_pt = await client.get_scoreboard(season=2026, season_type=2, week=12, region="BR", lang="pt-BR")
    sb_en = await client.get_scoreboard(season=2026, season_type=2, week=12, region="US", lang="en-US")
    assert sb_pt.games[0].status_detail == "FIM/TE"
    assert sb_en.games[0].status_detail == "Final/OT"


@pytest.mark.asyncio
async def test_head_to_head_excludes_unplayed_future_games() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    async with session_factory() as db:
        db.add_all(
            [
                HistoricalGame(
                    game_id="2024_07_KC_SF",
                    season=2024,
                    game_type="REG",
                    week=7,
                    gameday="2024-10-20",
                    away_team="KC",
                    home_team="SF",
                    away_score=28,
                    home_score=18,
                ),
                HistoricalGame(
                    game_id="2026_16_KC_SF",
                    season=2026,
                    game_type="REG",
                    week=16,
                    gameday="2026-12-27",
                    away_team="KC",
                    home_team="SF",
                    away_score=None,
                    home_score=None,
                ),
            ]
        )
        await db.commit()
        h2h = await get_head_to_head(db, team_a="KC", team_b="SF", years=10)

    await engine.dispose()
    assert h2h is not None
    assert h2h.total_games == 1
    assert len(h2h.games) == 1
    assert h2h.games[0].game_id == "2024_07_KC_SF"


def test_pickem_purges_legacy_fraudulent_and_invalid_picks() -> None:
    cache_store.clear()
    app.dependency_overrides[pickem_router.get_espn_client] = _mock_espn_client

    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "email": "legacy.fraud@gridiron.local",
                "display_name": "LegacyUser",
                "password": "secret123",
            },
        )
        if reg.status_code == 409:
            reg = client.post(
                "/api/v1/auth/login",
                json={"email": "legacy.fraud@gridiron.local", "password": "secret123"},
            )
        token = reg.json()["access_token"]
        uid = reg.json()["user"]["id"]
        headers = {"Authorization": f"Bearer {token}"}
        lg = client.post("/api/v1/pickem/leagues", headers=headers, json={"name": "Clean League"})
        league_id = lg.json()["id"]

    async def _seed_fraud_pick() -> None:
        async with AsyncSessionLocal() as db:
            db.add(
                UserPick(
                    user_id=uid,
                    game_id="401772001",
                    season=2026,
                    week=12,
                    picked_team="KC",
                    updated_at=datetime(2026, 11, 29, 12, 0, tzinfo=timezone.utc),
                )
            )
            await db.commit()

    asyncio.run(_seed_fraud_pick())

    with TestClient(app) as client:
        lb = client.get(f"/api/v1/pickem/leagues/{league_id}/leaderboard?season=2026&week=12", headers=headers)
        picks_res = client.get("/api/v1/pickem/picks?season=2026&week=12", headers=headers)
    app.dependency_overrides.clear()

    assert lb.status_code == 200
    assert lb.json()["entries"][0]["correct"] == 0
    assert lb.json()["entries"][0]["wrong"] == 0
    assert picks_res.status_code == 200
    assert picks_res.json()["picks"] == []


def test_resolve_broadcasts_matchup_override_uses_brasilia_date_and_custom_links() -> None:
    def _event(event_id: str, date: str, away: str, home: str) -> dict:
        return {
            "id": event_id,
            "date": date,
            "competitions": [
                {
                    "broadcasts": [{"names": ["CBS"]}],
                    "venue": {"address": {"country": "USA"}},
                    "competitors": [
                        {"homeAway": "home", "team": {"abbreviation": home}},
                        {"homeAway": "away", "team": {"abbreviation": away}},
                    ],
                }
            ],
        }

    exclusive = resolve_broadcasts(_event("1", "2026-12-06T18:00Z", "DET", "ATL"), region="BR", lang="pt-BR")
    assert [b.id for b in exclusive] == ["dazn_gamepass"]
    assert exclusive[0].url == "https://www.dazn.com/pt-BR/competitions/nfl"

    # 22h20 em Brasília = 01:20 UTC do dia seguinte
    snf = resolve_broadcasts(_event("2", "2026-12-07T01:20Z", "HOU", "PIT"), region="BR", lang="pt-BR")
    assert snf[0].url == "https://www.youtube.com/watch?v=330HdDtcCLg"
    assert "aquecimento" in (snf[0].note or "")
    assert [b.name for b in snf][1:] == ["NFL Game Pass (DAZN)", "SporTV 2 / Globoplay"]

    other_day = resolve_broadcasts(_event("3", "2026-12-13T18:00Z", "DET", "ATL"), region="BR", lang="pt-BR")
    assert "sportv_getv" in [b.id for b in other_day]


def test_resolve_broadcasts_week_14_matchup_overrides() -> None:
    """Semana 14 (TNF 10/12, domingo 13/12 e MNF 14/12) usa a data de Brasília."""

    def _event(event_id: str, date: str, away: str, home: str, network: str = "CBS") -> dict:
        return {
            "id": event_id,
            "date": date,
            "competitions": [
                {
                    "broadcasts": [{"names": [network]}],
                    "venue": {"address": {"country": "USA"}},
                    "competitors": [
                        {"homeAway": "home", "team": {"abbreviation": home}},
                        {"homeAway": "away", "team": {"abbreviation": away}},
                    ],
                }
            ],
        }

    rules = json.loads((DATA_DIR / "broadcasts_br.json").read_text(encoding="utf-8"))
    assert rules["providers"]["dazn_gamepass"]["url"] == "https://www.dazn.com/l/nfl-game-pass"
    assert rules["providers"]["getv_youtube"]["name"] == "ge tv (YouTube)"
    assert rules["providers"]["getv_youtube"]["url"] == "https://www.youtube.com/@getv"

    # 22h15 BRT de quinta = 01:15Z de sexta. ESPN/Disney+ não entra.
    tnf = resolve_broadcasts(_event("min-ne", "2026-12-11T01:15Z", "MIN", "NE", "PRIME VIDEO"), region="BR", lang="pt-BR")
    assert [b.id for b in tnf] == ["getv_youtube", "dazn_gamepass", "sportv_getv"]
    assert tnf[0].name == "ge tv (YouTube)"
    assert tnf[0].url == "https://www.youtube.com/watch?v=jc-mlJDj0NE"
    assert tnf[2].name == "SporTV / Globoplay"
    assert tnf[2].url == "https://globoplay.globo.com/canais/sportv/"

    nyg = resolve_broadcasts(_event("nyg-sea", "2026-12-13T21:25Z", "NYG", "SEA"), region="BR", lang="pt-BR")
    assert [b.id for b in nyg] == ["getv_youtube", "dazn_gamepass"]
    assert nyg[0].url == "https://www.youtube.com/watch?v=sJH2BeEz3G4"

    # 22h20 BRT de domingo = 01:20Z de segunda. SNF sem ESPN/Disney+.
    snf = resolve_broadcasts(_event("buf-gb", "2026-12-14T01:20Z", "BUF", "GB", "NBC"), region="BR", lang="pt-BR")
    assert [b.id for b in snf] == ["dazn_gamepass", "sportv_getv"]
    assert snf[1].name == "SporTV / Globoplay"

    # 22h15 BRT de segunda = 01:15Z de terça.
    mnf = resolve_broadcasts(_event("pit-jax", "2026-12-15T01:15Z", "PIT", "JAX", "ESPN"), region="BR", lang="pt-BR")
    assert [b.id for b in mnf] == ["dazn_gamepass", "espn_disney"]
    assert mnf[1].name == "ESPN / Disney+"

    afternoon = resolve_broadcasts(_event("kc-cin", "2026-12-13T18:00Z", "KC", "CIN"), region="BR", lang="pt-BR")
    assert [b.id for b in afternoon] == ["dazn_gamepass"]
    assert "Exclusivo" in (afternoon[0].note or "")

    sunday_only_dazn = [
        "KC@CIN",
        "ATL@CLE",
        "TEN@DET",
        "CHI@MIA",
        "DEN@NYJ",
        "IND@PHI",
        "HOU@WSH",
        "NO@CAR",
        "TB@BAL",
        "LAC@LV",
        "LAR@SF",
    ]
    for matchup in sunday_only_dazn:
        away, home = matchup.split("@")
        options = resolve_broadcasts(_event(matchup, "2026-12-13T18:00Z", away, home), region="BR", lang="pt-BR")
        assert [b.id for b in options] == ["dazn_gamepass"], matchup

    fallback = resolve_broadcasts(_event("fallback", "2026-11-22T18:00Z", "DAL", "NYG"), region="BR", lang="pt-BR")
    dazn = next(b for b in fallback if b.id == "dazn_gamepass")
    assert dazn.url == "https://www.dazn.com/l/nfl-game-pass"


def test_resolve_broadcasts_week_15_matchup_overrides() -> None:
    """Semana 15 (qui 17/12 a seg 21/12) usa a data de Brasília e só canais confirmados."""

    def _event(event_id: str, date: str, away: str, home: str, network: str = "CBS") -> dict:
        return {
            "id": event_id,
            "date": date,
            "competitions": [
                {
                    "broadcasts": [{"names": [network]}],
                    "venue": {"address": {"country": "USA"}},
                    "competitors": [
                        {"homeAway": "home", "team": {"abbreviation": home}},
                        {"homeAway": "away", "team": {"abbreviation": away}},
                    ],
                }
            ],
        }

    # 22h15 BRT de quinta = 01:15Z de sexta. ge tv + DAZN + SporTV, sem ESPN/Disney+.
    tnf = resolve_broadcasts(_event("sf-lac", "2026-12-18T01:15Z", "SF", "LAC", "PRIME VIDEO"), region="BR", lang="pt-BR")
    assert [b.id for b in tnf] == ["getv_youtube", "dazn_gamepass", "sportv_getv"]
    assert tnf[0].url == "https://www.youtube.com/watch?v=1tJqT87_-v8"
    assert tnf[2].name == "SporTV / Globoplay"
    assert tnf[2].url == "https://globoplay.globo.com/canais/sportv/"

    # Sábado: só DAZN. O segundo jogo cai em 01:20Z de domingo, mas é sábado em Brasília.
    sat_early = resolve_broadcasts(_event("sea-phi", "2026-12-19T22:00Z", "SEA", "PHI", "FOX"), region="BR", lang="pt-BR")
    assert [b.id for b in sat_early] == ["dazn_gamepass"]
    sat_night = resolve_broadcasts(_event("chi-buf", "2026-12-20T01:20Z", "CHI", "BUF", "CBS"), region="BR", lang="pt-BR")
    assert [b.id for b in sat_night] == ["dazn_gamepass"]

    # Domingo: ESPN 2 nos dois jogos da tarde confirmados.
    for away, home, date in (("CIN", "CAR", "2026-12-20T18:00Z"), ("DEN", "LV", "2026-12-20T21:25Z")):
        options = resolve_broadcasts(_event(f"{away}-{home}", date, away, home), region="BR", lang="pt-BR")
        assert [b.id for b in options] == ["dazn_gamepass", "espn_disney"], f"{away}@{home}"
        assert options[1].url == "https://www.disneyplus.com/pt-br"

    # ge tv no YouTube: DAL@LAR às 18h25, sem ESPN/Disney+.
    dal = resolve_broadcasts(_event("dal-lar", "2026-12-20T21:25Z", "DAL", "LAR"), region="BR", lang="pt-BR")
    assert [b.id for b in dal] == ["getv_youtube", "dazn_gamepass"]
    assert dal[0].url == "https://www.youtube.com/watch?v=SIbmJq0sL3w"

    sunday_only_dazn = [
        ("MIA", "GB", "2026-12-20T18:00Z"),
        ("IND", "TEN", "2026-12-20T18:00Z"),
        ("CLE", "NYG", "2026-12-20T18:00Z"),
        ("BAL", "PIT", "2026-12-20T18:00Z"),
        ("NO", "TB", "2026-12-20T18:00Z"),
        ("ATL", "WSH", "2026-12-20T18:00Z"),
        ("JAX", "HOU", "2026-12-20T18:00Z"),
        ("NYJ", "ARI", "2026-12-20T21:05Z"),
    ]
    for away, home, date in sunday_only_dazn:
        options = resolve_broadcasts(_event(f"{away}-{home}", date, away, home, "FOX"), region="BR", lang="pt-BR")
        assert [b.id for b in options] == ["dazn_gamepass"], f"{away}@{home}"
        assert "Exclusivo" in (options[0].note or "")

    # 22h20 BRT de domingo = 01:20Z de segunda. SNF sem ESPN/Disney+.
    snf = resolve_broadcasts(_event("det-min", "2026-12-21T01:20Z", "DET", "MIN", "NBC"), region="BR", lang="pt-BR")
    assert [b.id for b in snf] == ["dazn_gamepass", "sportv_getv"]

    # 22h15 BRT de segunda = 01:15Z de terça.
    mnf = resolve_broadcasts(_event("ne-kc", "2026-12-22T01:15Z", "NE", "KC", "ESPN"), region="BR", lang="pt-BR")
    assert [b.id for b in mnf] == ["dazn_gamepass", "espn_disney"]
    assert mnf[0].url == "https://www.dazn.com/pt-BR/competitions/nfl"


def test_resolve_broadcasts_week_16_matchup_overrides() -> None:
    """Semana 16 (qui 24/12 a seg 28/12, Natal) usa a data de Brasília e só canais confirmados."""

    def _event(event_id: str, date: str, away: str, home: str, network: str = "CBS") -> dict:
        return {
            "id": event_id,
            "date": date,
            "competitions": [
                {
                    "broadcasts": [{"names": [network]}],
                    "venue": {"address": {"country": "USA"}},
                    "competitors": [
                        {"homeAway": "home", "team": {"abbreviation": home}},
                        {"homeAway": "away", "team": {"abbreviation": away}},
                    ],
                }
            ],
        }

    def _ids(away: str, home: str, date: str, network: str = "CBS") -> list[str]:
        return [b.id for b in resolve_broadcasts(_event(f"{away}-{home}", date, away, home, network), region="BR", lang="pt-BR")]

    # 22h15 BRT de quinta 24/12 = 01:15Z de sexta. ge tv + DAZN + SporTV, sem ESPN/Disney+.
    tnf = resolve_broadcasts(_event("hou-phi", "2026-12-25T01:15Z", "HOU", "PHI", "PRIME VIDEO"), region="BR", lang="pt-BR")
    assert [b.id for b in tnf] == ["getv_youtube", "dazn_gamepass", "sportv_getv"]
    assert tnf[0].url == "https://www.youtube.com/watch?v=gE39OXBAhzs"

    # Natal: os dois jogos da tarde passam na Netflix; o da noite, no SporTV.
    for away, home, date in (("GB", "CHI", "2026-12-25T18:00Z"), ("BUF", "DEN", "2026-12-25T21:30Z")):
        options = resolve_broadcasts(_event(f"{away}-{home}", date, away, home, "NETFLIX"), region="BR", lang="pt-BR")
        assert [b.id for b in options] == ["dazn_gamepass", "netflix"], f"{away}@{home}"
        assert options[1].url == "https://www.netflix.com/br/"
    assert _ids("LAR", "SEA", "2026-12-26T01:15Z", "FOX") == ["dazn_gamepass", "sportv_getv"]

    # Sábado: SporTV nos dois jogos.
    assert _ids("CIN", "IND", "2026-12-26T21:30Z") == ["dazn_gamepass", "sportv_getv"]
    assert _ids("WSH", "MIN", "2026-12-27T01:00Z") == ["dazn_gamepass", "sportv_getv"]

    # Domingo à tarde.
    for away, home in (("TB", "ATL"), ("LAC", "MIA"), ("ARI", "NO"), ("NE", "NYJ")):
        options = resolve_broadcasts(_event(f"{away}-{home}", "2026-12-27T18:00Z", away, home, "FOX"), region="BR", lang="pt-BR")
        assert [b.id for b in options] == ["dazn_gamepass"], f"{away}@{home}"
        assert "Exclusivo" in (options[0].note or "")
    assert _ids("CAR", "PIT", "2026-12-27T18:00Z") == ["dazn_gamepass", "sportv_getv"]
    assert _ids("CLE", "BAL", "2026-12-27T18:00Z") == ["dazn_gamepass", "espn_disney"]

    ten = resolve_broadcasts(_event("ten-lv", "2026-12-27T21:05Z", "TEN", "LV"), region="BR", lang="pt-BR")
    assert [b.id for b in ten] == ["getv_youtube", "dazn_gamepass", "sportv_getv"]
    assert ten[0].url == "https://www.youtube.com/watch?v=xH2-6MpGtKg"
    sf = resolve_broadcasts(_event("sf-kc", "2026-12-27T21:25Z", "SF", "KC"), region="BR", lang="pt-BR")
    assert [b.id for b in sf] == ["dazn_gamepass", "espn_disney"]
    assert sf[1].url == "https://www.disneyplus.com/pt-br"

    # 22h20 BRT de domingo = 01:20Z de segunda. SNF no SporTV, sem ESPN/Disney+.
    assert _ids("JAX", "DAL", "2026-12-28T01:20Z", "NBC") == ["dazn_gamepass", "sportv_getv"]

    # 22h15 BRT de segunda = 01:15Z de terça.
    mnf = resolve_broadcasts(_event("nyg-det", "2026-12-29T01:15Z", "NYG", "DET", "ESPN"), region="BR", lang="pt-BR")
    assert [b.id for b in mnf] == ["dazn_gamepass", "espn_disney"]
    assert mnf[0].url == "https://www.dazn.com/pt-BR/competitions/nfl"


def test_resolve_broadcasts_week_17_matchup_overrides() -> None:
    """Semana 17 (qui 31/12 a seg 04/01) usa a data de Brasília e só canais confirmados."""

    def _event(event_id: str, date: str, away: str, home: str, network: str = "CBS") -> dict:
        return {
            "id": event_id,
            "date": date,
            "competitions": [
                {
                    "broadcasts": [{"names": [network]}],
                    "venue": {"address": {"country": "USA"}},
                    "competitors": [
                        {"homeAway": "home", "team": {"abbreviation": home}},
                        {"homeAway": "away", "team": {"abbreviation": away}},
                    ],
                }
            ],
        }

    def _ids(away: str, home: str, date: str, network: str = "CBS") -> list[str]:
        return [b.id for b in resolve_broadcasts(_event(f"{away}-{home}", date, away, home, network), region="BR", lang="pt-BR")]

    # 22h15 BRT de quinta 31/12 = 01:15Z de sexta. ge tv + DAZN + SporTV, sem ESPN/Disney+.
    tnf = resolve_broadcasts(_event("bal-cin", "2027-01-01T01:15Z", "BAL", "CIN", "PRIME VIDEO"), region="BR", lang="pt-BR")
    assert [b.id for b in tnf] == ["getv_youtube", "dazn_gamepass", "sportv_getv"]
    assert tnf[0].name == "ge tv (YouTube)"
    assert tnf[0].url == "https://www.youtube.com/watch?v=2E59LPoiIWE"
    assert tnf[2].name == "SporTV / Globoplay"
    assert tnf[2].url == "https://globoplay.globo.com/canais/sportv/"

    # Sábado: SporTV nos dois jogos. KC@LAC cai em 01:00Z de domingo, mas é sábado em Brasília.
    wsh = resolve_broadcasts(_event("wsh-jax", "2027-01-02T21:30Z", "WSH", "JAX"), region="BR", lang="pt-BR")
    assert [b.id for b in wsh] == ["dazn_gamepass", "sportv_getv"]
    assert "Ao vivo" in (wsh[0].note or "")
    assert "Exclusivo" not in (wsh[0].note or "")
    kc = resolve_broadcasts(_event("kc-lac", "2027-01-03T01:00Z", "KC", "LAC"), region="BR", lang="pt-BR")
    assert [b.id for b in kc] == ["dazn_gamepass", "sportv_getv"]
    assert "Ao vivo" in (kc[0].note or "")
    assert kc[1].url == "https://globoplay.globo.com/canais/sportv/"

    # Domingo à tarde: só DAZN nos jogos sem canal brasileiro confirmado.
    sunday_only_dazn = [
        ("NO", "ATL", "2027-01-03T18:00Z"),
        ("IND", "CLE", "2027-01-03T18:00Z"),
        ("PIT", "TEN", "2027-01-03T18:00Z"),
        ("BUF", "MIA", "2027-01-03T18:00Z"),
        ("MIN", "NYJ", "2027-01-03T18:00Z"),
        ("LAR", "TB", "2027-01-03T18:00Z"),
        ("LV", "ARI", "2027-01-03T21:05Z"),
    ]
    for away, home, date in sunday_only_dazn:
        options = resolve_broadcasts(_event(f"{away}-{home}", date, away, home, "FOX"), region="BR", lang="pt-BR")
        assert [b.id for b in options] == ["dazn_gamepass"], f"{away}@{home}"
        assert "Exclusivo" in (options[0].note or "")
        assert options[0].url == "https://www.dazn.com/pt-BR/competitions/nfl"

    assert _ids("NYG", "DAL", "2027-01-03T18:00Z") == ["dazn_gamepass", "sportv_getv"]
    assert _ids("SEA", "CAR", "2027-01-03T18:00Z") == ["dazn_gamepass", "espn_disney"]

    # DET@CHI fica sem YouTube: a live do ge tv desta semana é só BAL@CIN.
    det = resolve_broadcasts(_event("det-chi", "2027-01-03T21:25Z", "DET", "CHI"), region="BR", lang="pt-BR")
    assert [b.id for b in det] == ["dazn_gamepass", "sportv_getv"]
    assert "getv_youtube" not in [b.id for b in det]
    phi = resolve_broadcasts(_event("phi-sf", "2027-01-03T21:25Z", "PHI", "SF"), region="BR", lang="pt-BR")
    assert [b.id for b in phi] == ["dazn_gamepass", "espn_disney"]
    assert phi[1].url == "https://www.disneyplus.com/pt-br"

    # 22h20 BRT de domingo = 01:20Z de segunda. SNF no SporTV, sem ESPN/Disney+.
    assert _ids("DEN", "NE", "2027-01-04T01:20Z", "NBC") == ["dazn_gamepass", "sportv_getv"]

    # 22h15 BRT de segunda = 01:15Z de terça.
    mnf = resolve_broadcasts(_event("hou-gb", "2027-01-05T01:15Z", "HOU", "GB", "ESPN"), region="BR", lang="pt-BR")
    assert [b.id for b in mnf] == ["dazn_gamepass", "espn_disney"]
    assert mnf[0].url == "https://www.dazn.com/pt-BR/competitions/nfl"
    assert mnf[1].name == "ESPN / Disney+"


@pytest.mark.asyncio
async def test_news_drops_imageless_rss_duplicate_of_api_story() -> None:
    api_article = {
        "articles": [
            {
                "id": "50734700",
                "headline": "Tyreek Hill suspended for the rest of the season",
                "description": "The receiver is out.",
                "published": "2026-12-10T12:00:00Z",
                "links": {"web": {"href": "https://www.espn.com/nfl/story/_/id/50734700/tyreek-hill"}},
                "images": [{"type": "header", "url": "https://a.espncdn.com/photo/hill.jpg"}],
            }
        ]
    }
    rss = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel>
      <item>
        <title>Free agent WR Tyreek Hill suspended by NFL</title>
        <link>https://www.espn.com/nfl/story/_/id/50734700/tyreek-hill-rss</link>
        <description>No photo in the feed.</description>
        <pubDate>Thu, 10 Dec 2026 15:00:00 GMT</pubDate>
      </item>
    </channel></rss>"""

    def _transport(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "/news" in url and "rss" not in url:
            return httpx.Response(200, json=api_article)
        return httpx.Response(200, text=rss)

    cache_store.clear()
    client = ESPNClient(transport=httpx.MockTransport(_transport))
    res = await client.get_news(lang="en-US", limit=10, include_en=True)
    assert len(res.items) == 1
    assert res.items[0].image_url == "https://a.espncdn.com/photo/hill.jpg"
    assert res.items[0].title.startswith("Tyreek Hill")


def test_balance_parentheses_closes_unbalanced_scoring_text() -> None:
    raw = "Rome Odunze 49 Yd passe de Caleb Williams (Cairo Santos Ponto Extra"
    assert balance_parentheses(raw) == raw + ")"
    closed = "Trevor Lawrence 9 Jardas de Corrida (Cam Little PAT Failed)"
    assert balance_parentheses(closed) == closed
    assert balance_parentheses("Cam Little 33 Yd Field Goal") == "Cam Little 33 Yd Field Goal"


def test_rss_html_image_is_proxied_for_profootballrumors() -> None:
    xml = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
      <channel><title>PFR</title>
        <item>
          <title>Jaguars Extend S Jessie Bates</title>
          <link>https://www.profootballrumors.com/2026/12/jaguars-extend-bates</link>
          <description>Jacksonville keeps the safety.</description>
          <content:encoded><![CDATA[<p><img src="https://www.profootballrumors.com/files/2026/12/bates.jpg" /></p>]]></content:encoded>
          <pubDate>Thu, 10 Dec 2026 15:00:04 +0000</pubDate>
        </item>
        <item>
          <title>Chiefs win on Sunday</title>
          <link>https://ge.globo.com/nfl/chiefs</link>
          <description>Kansas City.</description>
          <enclosure url="https://s2-ge.glbimg.com/photo.jpg" type="image/jpeg" />
          <pubDate>Thu, 10 Dec 2026 12:00:00 GMT</pubDate>
        </item>
        <item>
          <title>NBA committee recommends a Vegas bid</title>
          <link>https://www.espn.com/nba/story/_/id/50741467/vegas</link>
          <description>Not an NFL story.</description>
          <pubDate>Thu, 10 Dec 2026 12:00:00 GMT</pubDate>
        </item>
      </channel>
    </rss>"""
    items = parse_rss_content(xml, source="TestRSS", language="en", teams=load_teams_meta())
    by_title = {item.title: item for item in items}
    proxied = by_title["Jaguars Extend S Jessie Bates"].image_url or ""
    assert proxied.startswith("/api/v1/news/image?src=")
    assert "profootballrumors.com" in proxied
    assert by_title["Chiefs win on Sunday"].image_url == "https://s2-ge.glbimg.com/photo.jpg"
    assert "NBA committee recommends a Vegas bid" not in by_title


@pytest.mark.asyncio
async def test_news_image_proxy_allowlist() -> None:
    jpeg = b"\xff\xd8\xff\xe0" + b"\x00" * 20

    def _ok(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=jpeg, headers={"content-type": "application/octet-stream"})

    data, media = await fetch_allowlisted_news_image(
        "https://www.profootballrumors.com/files/2026/12/bates.jpg",
        transport=httpx.MockTransport(_ok),
    )
    assert media == "image/jpeg"
    assert data.startswith(b"\xff\xd8")

    with pytest.raises(NewsImageError):
        await fetch_allowlisted_news_image(
            "https://evil.example/secret.jpg",
            transport=httpx.MockTransport(_ok),
        )

    with TestClient(app) as client:
        denied = client.get("/api/v1/news/image", params={"src": "https://evil.example/secret.jpg"})
    assert denied.status_code == 400
    assert "VAPID" not in denied.text
