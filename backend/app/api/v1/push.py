"""Endpoints de assinatura e envio de alertas Web Push (PWA)."""

import json
from fastapi import APIRouter, Depends, HTTPException
from pywebpush import WebPushException, webpush
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import AsyncSessionLocal, get_db
from app.models.entities import PushSubscription, SentAlertLog
from app.schemas.nfl import (
    PushPreferencesRequest,
    PushSubscribeRequest,
    PushSubscriptionResponse,
    PushVapidKeyResponse,
)
from app.services.espn_client import ESPNClient
from app.services.push_worker import check_and_dispatch_alerts

router = APIRouter(prefix="/push", tags=["Web Push"])


def get_espn_client() -> ESPNClient:
    return ESPNClient()


@router.get("/status")
async def get_push_status(db: AsyncSession = Depends(get_db)) -> dict[str, int | bool]:
    settings = get_settings()
    subs_count = await db.scalar(select(func.count()).select_from(PushSubscription))
    alerts_count = await db.scalar(select(func.count()).select_from(SentAlertLog))
    return {
        "scheduler_enabled": settings.enable_scheduler,
        "vapid_configured": bool(settings.vapid_public_key.strip() and settings.vapid_private_key.strip()),
        "subscriptions_count": int(subs_count or 0),
        "recent_alerts_count": int(alerts_count or 0),
    }


@router.post("/run-check")
async def trigger_push_check(
    client: ESPNClient = Depends(get_espn_client),
) -> dict[str, int]:
    return await check_and_dispatch_alerts(db_factory=AsyncSessionLocal, espn_client=client)


@router.get("/vapid-public-key", response_model=PushVapidKeyResponse)
async def get_vapid_public_key() -> PushVapidKeyResponse:
    settings = get_settings()
    pub = settings.vapid_public_key.strip()
    priv = settings.vapid_private_key.strip()
    return PushVapidKeyResponse(
        configured=bool(pub and priv),
        public_key=pub or None,
    )


@router.post("/subscribe", response_model=PushSubscriptionResponse)
async def subscribe_push(
    payload: PushSubscribeRequest,
    db: AsyncSession = Depends(get_db),
) -> PushSubscriptionResponse:
    existing = await db.get(PushSubscription, payload.endpoint)
    if existing is None:
        existing = PushSubscription(
            endpoint=payload.endpoint,
            p256dh=payload.keys.p256dh,
            auth=payload.keys.auth,
            favorite_team=payload.favorite_team,
            locale=payload.locale,
            notify_kickoff=payload.notify_kickoff,
            notify_news=payload.notify_news,
            notify_final=payload.notify_final,
        )
        db.add(existing)
    else:
        existing.p256dh = payload.keys.p256dh
        existing.auth = payload.keys.auth
        existing.favorite_team = payload.favorite_team
        existing.locale = payload.locale
        existing.notify_kickoff = payload.notify_kickoff
        existing.notify_news = payload.notify_news
        existing.notify_final = payload.notify_final

    await db.commit()
    return PushSubscriptionResponse(
        status="subscribed",
        endpoint=existing.endpoint,
        favorite_team=existing.favorite_team,
        notify_kickoff=existing.notify_kickoff,
        notify_news=existing.notify_news,
        notify_final=existing.notify_final,
    )


@router.patch("/preferences", response_model=PushSubscriptionResponse)
async def update_push_preferences(
    payload: PushPreferencesRequest,
    db: AsyncSession = Depends(get_db),
) -> PushSubscriptionResponse:
    existing = await db.get(PushSubscription, payload.endpoint)
    if existing is None:
        raise HTTPException(status_code=404, detail="Subscription not found")

    if payload.favorite_team is not None:
        existing.favorite_team = payload.favorite_team
    if payload.locale is not None:
        existing.locale = payload.locale
    if payload.notify_kickoff is not None:
        existing.notify_kickoff = payload.notify_kickoff
    if payload.notify_news is not None:
        existing.notify_news = payload.notify_news
    if payload.notify_final is not None:
        existing.notify_final = payload.notify_final

    await db.commit()
    return PushSubscriptionResponse(
        status="updated",
        endpoint=existing.endpoint,
        favorite_team=existing.favorite_team,
        notify_kickoff=existing.notify_kickoff,
        notify_news=existing.notify_news,
        notify_final=existing.notify_final,
    )


@router.delete("/subscribe")
async def unsubscribe_push(
    endpoint: str,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    existing = await db.get(PushSubscription, endpoint)
    if existing is not None:
        await db.delete(existing)
        await db.commit()
    return {"status": "unsubscribed"}


@router.post("/test")
async def send_test_push(
    endpoint: str,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    existing = await db.get(PushSubscription, endpoint)
    if existing is None:
        raise HTTPException(status_code=404, detail="Subscription not found")

    settings = get_settings()
    if not (settings.vapid_public_key.strip() and settings.vapid_private_key.strip()):
        return {
            "status": "simulated",
            "message": "VAPID keys not configured; use local Notification API preview.",
        }

    body = json.dumps(
        {
            "title": "Gridiron Hub — NFL",
            "body": f"Alertas ativos para {existing.favorite_team or 'NFL'}!",
        }
    )
    try:
        webpush(
            subscription_info={
                "endpoint": existing.endpoint,
                "keys": {"p256dh": existing.p256dh, "auth": existing.auth},
            },
            data=body,
            vapid_private_key=settings.vapid_private_key.strip(),
            vapid_claims={"sub": settings.vapid_subject},
        )
    except WebPushException as exc:
        raise HTTPException(status_code=502, detail=f"Web Push failed: {exc}") from exc

    return {"status": "sent"}
