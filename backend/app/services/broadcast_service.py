"""Motor de resolução 'Onde Assistir' para Brasil (BR) e Estados Unidos (US)."""

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import BroadcastOverride
from app.schemas.nfl import BroadcastOption, BroadcastProviderInfo

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

US_NETWORK_META: dict[str, tuple[str, str]] = {
    "CBS": ("tv", "https://www.paramountplus.com/shows/nfl-on-cbs/"),
    "FOX": ("tv", "https://www.foxsports.com/nfl"),
    "NBC": ("tv", "https://www.peacocktv.com/sports/nfl"),
    "ESPN": ("tv", "https://www.espn.com/watch/"),
    "ABC": ("tv", "https://www.espn.com/watch/"),
    "PRIME VIDEO": ("streaming", "https://www.amazon.com/gp/video/storefront"),
    "AMAZON PRIME VIDEO": ("streaming", "https://www.amazon.com/gp/video/storefront"),
    "NFL NET": ("tv", "https://www.nfl.com/network/watch/nfl-network-live"),
    "NFL NETWORK": ("tv", "https://www.nfl.com/network/watch/nfl-network-live"),
    "PEACOCK": ("streaming", "https://www.peacocktv.com/sports/nfl"),
    "NETFLIX": ("streaming", "https://www.netflix.com"),
    "ESPN+": ("streaming", "https://plus.espn.com"),
}


def _load_br_rules() -> dict[str, Any]:
    path = DATA_DIR / "broadcasts_br.json"
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def _extract_us_network_names(event: dict[str, Any]) -> list[str]:
    competitions = event.get("competitions") or []
    if not competitions:
        return []
    comp = competitions[0]
    names: list[str] = []

    for broadcast in comp.get("broadcasts") or []:
        for name in broadcast.get("names") or []:
            cleaned = str(name).strip()
            if cleaned and cleaned not in names:
                names.append(cleaned)
        media = broadcast.get("media") or {}
        for key in ("shortName", "name"):
            media_name = str(media.get(key) or "").strip()
            if media_name and media_name not in names:
                names.append(media_name)
                break

    for geo in comp.get("geoBroadcasts") or []:
        market = (geo.get("market") or {}).get("type", "").lower()
        media_name = ((geo.get("media") or {}).get("shortName") or "").strip()
        if media_name and market in ("national", "") and media_name not in names:
            names.append(media_name)

    return names


def _is_primetime_or_national(event: dict[str, Any], us_networks: list[str], rules: dict[str, Any]) -> bool:
    primetime_nets = {n.upper() for n in rules.get("primetime_us_networks", [])}
    if any(net.upper() in primetime_nets for net in us_networks):
        return True

    date_str = event.get("date")
    if date_str:
        try:
            dt = datetime.fromisoformat(date_str.replace("Z", "+00:00")).astimezone(timezone.utc)
            # Quinta (3), Segunda (0) ou madrugada UTC (jogos noturnos SNF/TNF/MNF)
            if dt.weekday() in (0, 3, 4) or dt.hour >= 23 or dt.hour <= 3:
                return True
        except ValueError:
            pass
    return False


DOMESTIC_COUNTRIES = {
    "USA",
    "UNITED STATES",
    "UNITED STATES OF AMERICA",
    "US",
    "EUA",
    "ESTADOS UNIDOS",
    "ESTADOS UNIDOS DA AMÉRICA",
}


def _is_special_international_game(event: dict[str, Any]) -> bool:
    competitions = event.get("competitions") or []
    if not competitions:
        return False
    venue = competitions[0].get("venue") or {}
    country = ((venue.get("address") or {}).get("country") or "").strip().upper()
    if country and country not in DOMESTIC_COUNTRIES:
        return True
    notes = competitions[0].get("notes") or []
    for note in notes:
        headline = str(note.get("headline") or "").lower()
        if any(k in headline for k in ("brazil", "são paulo", "london", "munich", "madrid", "frankfurt", "international")):
            return True
    return False


def load_br_providers() -> list[BroadcastProviderInfo]:
    rules = _load_br_rules()
    providers = rules.get("providers", {})
    return [
        BroadcastProviderInfo(
            id=meta["id"],
            name=meta["name"],
            type=meta.get("type", "streaming"),
        )
        for meta in providers.values()
    ]


async def load_db_broadcast_overrides(db: AsyncSession) -> dict[str, tuple[list[str], str | None]]:
    rows = (await db.execute(select(BroadcastOverride))).scalars().all()
    result: dict[str, tuple[list[str], str | None]] = {}
    for row in rows:
        try:
            providers = json.loads(row.providers_json)
            if isinstance(providers, list):
                result[row.game_id] = ([str(p) for p in providers], row.custom_note)
        except json.JSONDecodeError:
            continue
    return result


def resolve_broadcasts(
    event: dict[str, Any],
    region: str = "BR",
    lang: str = "pt-BR",
    db_overrides: dict[str, tuple[list[str], str | None]] | None = None,
) -> list[BroadcastOption]:
    """Retorna lista normalizada de canais/streamings para a região escolhida."""
    normalized_region = region.upper()
    is_pt = lang.lower().startswith("pt")
    us_networks = _extract_us_network_names(event)

    if normalized_region == "US":
        options: list[BroadcastOption] = []
        for net in us_networks:
            b_type, url = US_NETWORK_META.get(net.upper(), ("tv", "https://www.nfl.com/ways-to-watch/"))
            options.append(
                BroadcastOption(
                    id=f"us_{net.lower().replace(' ', '_')}",
                    name=net,
                    type=b_type,
                    url=url,
                    note="US National / Regional Broadcast" if not is_pt else "Transmissão EUA",
                    region="US",
                )
            )
        if not options:
            options.append(
                BroadcastOption(
                    id="us_nfl_plus",
                    name="NFL+",
                    type="streaming",
                    url="https://www.nfl.com/plus/",
                    note="Check local TV listings" if not is_pt else "Consulte programação local dos EUA",
                    region="US",
                )
            )
        return options

    # Região BR
    rules = _load_br_rules()
    providers = rules.get("providers", {})
    overrides = rules.get("game_overrides", {})
    event_id = str(event.get("id") or "")

    custom_note: str | None = None
    provider_ids: list[str] = []
    if db_overrides and event_id in db_overrides:
        provider_ids, custom_note = db_overrides[event_id]
    elif event_id in overrides:
        provider_ids = list(overrides[event_id])
    else:
        provider_ids.append("dazn_gamepass")
        if _is_primetime_or_national(event, us_networks, rules):
            provider_ids.append("espn_disney")
        else:
            # Jogos de domingo: ESPN/Disney+ e SporTV/ge TV exibem confrontos selecionados
            provider_ids.extend(["espn_disney", "sportv_getv"])

        if _is_special_international_game(event) and "cazetv" not in provider_ids:
            provider_ids.append("cazetv")

    result: list[BroadcastOption] = []
    for pid in provider_ids:
        meta = providers.get(pid)
        if not meta:
            continue
        note = custom_note or (meta.get("note_pt") if is_pt else meta.get("note_en"))
        result.append(
            BroadcastOption(
                id=meta["id"],
                name=meta["name"],
                type=meta.get("type", "streaming"),
                url=meta.get("url"),
                note=note,
                region="BR",
            )
        )
    return result
