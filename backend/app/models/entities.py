"""Definição das tabelas ORM da aplicação."""

from datetime import datetime, timezone
from sqlalchemy import DateTime, String, Text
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
