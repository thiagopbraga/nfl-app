"""Endpoints de curadoria semanal de canais 'Onde Assistir' no Brasil."""

from datetime import datetime, timezone
import json

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cache_store
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_optional_user
from app.models.entities import BroadcastOverride, User
from app.schemas.nfl import (
    BroadcastOverrideItem,
    BroadcastOverrideRequest,
    BroadcastOverridesResponse,
)
from app.services.broadcast_service import load_br_providers

router = APIRouter(prefix="/broadcasts", tags=["Broadcast Curation"])


def _require_admin_access(user: User | None, x_admin_key: str | None) -> None:
    configured_key = get_settings().admin_api_key.strip()
    if configured_key and x_admin_key == configured_key:
        return
    if user is not None and user.is_admin:
        return
    if user is None:
        raise HTTPException(
            status_code=401,
            detail="Administrator authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    raise HTTPException(status_code=403, detail="Administrator privileges required")


@router.get("/overrides", response_model=BroadcastOverridesResponse)
async def list_broadcast_overrides(
    db: AsyncSession = Depends(get_db),
) -> BroadcastOverridesResponse:
    rows = (await db.execute(select(BroadcastOverride))).scalars().all()
    items: list[BroadcastOverrideItem] = []
    for r in rows:
        try:
            provs = json.loads(r.providers_json)
        except json.JSONDecodeError:
            provs = []
        items.append(
            BroadcastOverrideItem(
                game_id=r.game_id,
                providers=[str(p) for p in provs],
                custom_note=r.custom_note,
            )
        )
    return BroadcastOverridesResponse(
        providers=load_br_providers(),
        overrides=items,
    )


@router.put("/overrides/{game_id}", response_model=BroadcastOverrideItem)
async def upsert_broadcast_override(
    game_id: str,
    payload: BroadcastOverrideRequest,
    x_admin_key: str | None = Header(default=None),
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> BroadcastOverrideItem:
    _require_admin_access(user, x_admin_key)

    valid_ids = {p.id for p in load_br_providers()}
    cleaned_providers = [p for p in payload.providers if p in valid_ids]
    if not cleaned_providers:
        raise HTTPException(status_code=400, detail="Select at least one valid BR provider")

    now = datetime.now(timezone.utc)
    existing = await db.get(BroadcastOverride, game_id)
    if existing is None:
        existing = BroadcastOverride(
            game_id=game_id,
            providers_json=json.dumps(cleaned_providers),
            custom_note=payload.custom_note,
            updated_at=now,
        )
        db.add(existing)
    else:
        existing.providers_json = json.dumps(cleaned_providers)
        existing.custom_note = payload.custom_note
        existing.updated_at = now

    await db.commit()
    cache_store.clear("live")
    cache_store.clear("scoreboard")

    return BroadcastOverrideItem(
        game_id=game_id,
        providers=cleaned_providers,
        custom_note=existing.custom_note,
    )


@router.delete("/overrides/{game_id}")
async def delete_broadcast_override(
    game_id: str,
    x_admin_key: str | None = Header(default=None),
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    _require_admin_access(user, x_admin_key)
    existing = await db.get(BroadcastOverride, game_id)
    if existing is not None:
        await db.delete(existing)
        await db.commit()
        cache_store.clear("live")
        cache_store.clear("scoreboard")
    return {"status": "deleted", "game_id": game_id}
