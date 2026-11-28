"""Worker assíncrono para varredura e disparo automático de alertas Web Push."""

from datetime import datetime, timedelta, timezone
import json
from typing import Any

from pywebpush import WebPushException, webpush
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.models.entities import PushSubscription, SentAlertLog
from app.services.espn_client import ESPNClient


def _parse_utc(date_str: str) -> datetime | None:
    if not date_str:
        return None
    try:
        return datetime.fromisoformat(date_str.replace("Z", "+00:00")).astimezone(timezone.utc)
    except ValueError:
        return None


async def check_and_dispatch_alerts(
    db_factory: async_sessionmaker = AsyncSessionLocal,
    espn_client: ESPNClient | None = None,
    now_utc: datetime | None = None,
) -> dict[str, int]:
    """Verifica jogos e notícias e envia notificações Web Push não duplicadas."""
    client = espn_client or ESPNClient()
    current_time = now_utc or datetime.now(timezone.utc)
    settings = get_settings()
    vapid_ready = bool(settings.vapid_public_key.strip() and settings.vapid_private_key.strip())

    async with db_factory() as db:
        subs = (await db.execute(select(PushSubscription))).scalars().all()
        if not subs:
            return {"checked_subscriptions": 0, "alerts_triggered": 0, "delivered": 0}

        try:
            scoreboard = await client.get_scoreboard(region="BR", lang="pt-BR")
        except Exception:
            scoreboard = None

        try:
            news_resp = await client.get_news(lang="pt-BR", limit=15, include_en=True)
        except Exception:
            news_resp = None

        triggered = 0
        delivered = 0

        for sub in subs:
            if not sub.favorite_team:
                continue
            fav = sub.favorite_team.upper()
            is_pt = sub.locale.lower().startswith("pt")
            candidates: list[tuple[str, str, str, str, str]] = []

            if scoreboard:
                for g in scoreboard.games:
                    if fav not in (g.home.team_abbr, g.away.team_abbr):
                        continue

                    if sub.notify_kickoff and g.status_state == "pre":
                        dt_game = _parse_utc(g.date_utc)
                        if dt_game is not None and timedelta(0) <= (dt_game - current_time) <= timedelta(minutes=35):
                            title = (
                                f"Kickoff em breve: {g.short_name}"
                                if is_pt
                                else f"Kickoff soon: {g.short_name}"
                            )
                            body = (
                                f"O jogo do {fav} começa em instantes!"
                                if is_pt
                                else f"{fav} game starts shortly!"
                            )
                            candidates.append(
                                (f"kickoff:{sub.endpoint}:{g.id}", "kickoff", title, body, f"/games/{g.id}")
                            )

                    if sub.notify_final and g.status_state == "post":
                        away_pts = g.away.score if g.away.score is not None else 0
                        home_pts = g.home.score if g.home.score is not None else 0
                        score_text = f"{g.away.team_abbr} {away_pts} - {home_pts} {g.home.team_abbr}"
                        title = (
                            f"Placar Final: {g.short_name}"
                            if is_pt
                            else f"Final Score: {g.short_name}"
                        )
                        candidates.append(
                            (f"final:{sub.endpoint}:{g.id}", "final", title, score_text, f"/games/{g.id}")
                        )

            if sub.notify_news and news_resp:
                matching_news = [item for item in news_resp.items if fav in item.team_abbrs]
                if matching_news:
                    latest = matching_news[0]
                    title = f"Notícia {fav}" if is_pt else f"{fav} News"
                    candidates.append(
                        (f"news:{sub.endpoint}:{latest.id}", "news", title, latest.title, "/news")
                    )

            for alert_key, category, title, body, url in candidates:
                already_sent = await db.get(SentAlertLog, alert_key)
                if already_sent is not None:
                    continue

                if vapid_ready:
                    payload = json.dumps(
                        {"title": title, "body": body, "url": url, "tag": category},
                        ensure_ascii=False,
                    )
                    try:
                        webpush(
                            subscription_info={
                                "endpoint": sub.endpoint,
                                "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                            },
                            data=payload,
                            vapid_private_key=settings.vapid_private_key.strip(),
                            vapid_claims={"sub": settings.vapid_subject},
                        )
                        delivered += 1
                    except WebPushException:
                        pass

                db.add(
                    SentAlertLog(
                        alert_key=alert_key,
                        endpoint=sub.endpoint,
                        category=category,
                        title=title[:255],
                    )
                )
                triggered += 1

        await db.commit()
        return {
            "checked_subscriptions": len(subs),
            "alerts_triggered": triggered,
            "delivered": delivered,
        }
