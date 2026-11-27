"""Cache em memória com TTL configurável por categoria de dados NFL."""

from typing import Any
from cachetools import TTLCache

LIVE_TTL = 45
SCOREBOARD_TTL = 300
TEAMS_TTL = 3600
STANDINGS_TTL = 900
NEWS_TTL = 600


class TTLCacheStore:
    """Gerenciador simples de múltiplos buckets TTLCache."""

    def __init__(self) -> None:
        self._buckets: dict[str, TTLCache[str, Any]] = {
            "live": TTLCache(maxsize=64, ttl=LIVE_TTL),
            "scoreboard": TTLCache(maxsize=256, ttl=SCOREBOARD_TTL),
            "teams": TTLCache(maxsize=128, ttl=TEAMS_TTL),
            "standings": TTLCache(maxsize=64, ttl=STANDINGS_TTL),
            "news": TTLCache(maxsize=128, ttl=NEWS_TTL),
        }

    def get(self, bucket: str, key: str) -> Any | None:
        cache = self._buckets.get(bucket)
        if cache is None:
            return None
        return cache.get(key)

    def set(self, bucket: str, key: str, value: Any) -> None:
        cache = self._buckets.get(bucket)
        if cache is not None:
            cache[key] = value

    def clear(self, bucket: str | None = None) -> None:
        if bucket:
            if bucket in self._buckets:
                self._buckets[bucket].clear()
            return
        for cache in self._buckets.values():
            cache.clear()


cache_store = TTLCacheStore()
