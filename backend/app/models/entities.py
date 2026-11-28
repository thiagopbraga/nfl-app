"""Definição das tabelas ORM da aplicação."""

from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class NewsTranslationCache(Base):
    """Cache persistente de traduções/resumos EN -> PT-BR para notícias."""

    __tablename__ = "news_translation_cache"

    article_key: Mapped[str] = mapped_column(String(255), primary_key=True)
    original_title: Mapped[str] = mapped_column(Text, nullable=False)
    translated_title: Mapped[str] = mapped_column(Text, nullable=False)
    summary_pt: Mapped[str] = mapped_column(Text, nullable=False)
    key_points_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    provider: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class HistoricalGame(Base):
    """Jogos históricos sincronizados do nflverse (nflreadpy)."""

    __tablename__ = "historical_games"

    game_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    season: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    game_type: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    week: Mapped[int] = mapped_column(Integer, nullable=False)
    gameday: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    away_team: Mapped[str] = mapped_column(String(8), index=True, nullable=False)
    home_team: Mapped[str] = mapped_column(String(8), index=True, nullable=False)
    away_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    home_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    stadium: Mapped[str | None] = mapped_column(String(150), nullable=True)
    overtime: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
