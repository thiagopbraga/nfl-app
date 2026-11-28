"""Endpoint de destaques brasileiros na NFL e jogos internacionais."""

from functools import lru_cache
import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Query

from app.schemas.nfl import (
    BrazilSpotlightResponse,
    BrazilianPlayerSpotlight,
    GameCard,
    InternationalGameSpotlight,
)
from app.services.espn_client import ESPNClient, teams_by_abbr

DATA_DIR = Path(__file__).resolve().parent.parent.parent / "data"

router = APIRouter(prefix="/brazil-spotlight", tags=["Brazil Spotlight"])


def get_espn_client() -> ESPNClient:
    return ESPNClient()


@lru_cache
def _load_spotlight_data() -> dict[str, Any]:
    path = DATA_DIR / "brazil_spotlight.json"
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


@router.get("", response_model=BrazilSpotlightResponse)
async def get_brazil_spotlight(
    lang: str = Query(default="pt-BR"),
    client: ESPNClient = Depends(get_espn_client),
) -> BrazilSpotlightResponse:
    is_pt = lang.lower().startswith("pt")
    raw = _load_spotlight_data()

    teams_map = teams_by_abbr()
    try:
        teams_resp = await client.get_teams()
        for t in teams_resp.teams:
            teams_map = {**teams_map, t.abbr: t}
    except Exception:
        pass

    scoreboard_games: list[GameCard] = []
    try:
        sb = await client.get_scoreboard(region="BR", lang=lang)
        scoreboard_games = sb.games
    except Exception:
        pass

    players: list[BrazilianPlayerSpotlight] = []
    for p in raw.get("players", []):
        abbr = p["team_abbr"]
        meta = teams_map.get(abbr)
        next_game = next(
            (g for g in scoreboard_games if g.home.team_abbr == abbr or g.away.team_abbr == abbr),
            None,
        )
        players.append(
            BrazilianPlayerSpotlight(
                id=p["id"],
                name=p["name"],
                position=p["position"],
                jersey=p["jersey"],
                team_abbr=abbr,
                team_name=meta.name if meta else abbr,
                team_logo=meta.logo_url if meta else "",
                team_record=meta.record if meta else None,
                birthplace=p["birthplace"],
                bio=p["bio_pt"] if is_pt else p["bio_en"],
                milestones=p["milestones_pt"] if is_pt else p["milestones_en"],
                next_game=next_game,
            )
        )

    intl_highlights = [
        InternationalGameSpotlight(
            id=item["id"],
            title=item["title_pt"] if is_pt else item["title_en"],
            location=item["location"],
            description=item["description_pt"] if is_pt else item["description_en"],
            tag=item["tag"],
        )
        for item in raw.get("international_highlights", [])
    ]

    intl_games = [
        g
        for g in scoreboard_games
        if any("CazéTV" in b.name for b in g.broadcasts)
        or (g.city and g.city.lower() in ("são paulo", "sao paulo", "london", "munich", "madrid", "frankfurt"))
    ]

    return BrazilSpotlightResponse(
        players=players,
        international_highlights=intl_highlights,
        international_games=intl_games,
    )
