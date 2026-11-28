"""Modelos ORM do banco SQLite/PostgreSQL."""

from app.models.entities import HistoricalGame, NewsTranslationCache

__all__ = ["NewsTranslationCache", "HistoricalGame"]
