"""Definição das tabelas ORM da aplicação."""

from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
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


class PushSubscription(Base):
    """Assinatura anônima PWA Web Push e preferências de alertas por time."""

    __tablename__ = "push_subscriptions"

    endpoint: Mapped[str] = mapped_column(String(500), primary_key=True)
    p256dh: Mapped[str] = mapped_column(String(255), nullable=False)
    auth: Mapped[str] = mapped_column(String(255), nullable=False)
    favorite_team: Mapped[str | None] = mapped_column(String(8), nullable=True)
    locale: Mapped[str] = mapped_column(String(16), nullable=False, default="pt-BR")
    notify_kickoff: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    notify_news: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    notify_final: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class User(Base):
    """Conta de usuário para sincronização de preferências e bolão Pick'em."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    favorite_team: Mapped[str | None] = mapped_column(String(8), nullable=True)
    region: Mapped[str] = mapped_column(String(4), nullable=False, default="BR")
    locale: Mapped[str] = mapped_column(String(16), nullable=False, default="pt-BR")
    spoiler_free: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_admin: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class UserPick(Base):
    """Palpites semanais salvos por usuário."""

    __tablename__ = "user_picks"
    __table_args__ = (UniqueConstraint("user_id", "game_id", name="uq_user_game_pick"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    game_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    season: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    week: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    picked_team: Mapped[str] = mapped_column(String(8), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class PickemLeague(Base):
    """Liga privada de Pick'em entre amigos."""

    __tablename__ = "pickem_leagues"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    invite_code: Mapped[str] = mapped_column(String(12), unique=True, index=True, nullable=False)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class LeagueMember(Base):
    """Associação usuário <-> liga privada."""

    __tablename__ = "league_members"

    league_id: Mapped[int] = mapped_column(ForeignKey("pickem_leagues.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    joined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class SentAlertLog(Base):
    """Registro de alertas já disparados para evitar duplicidade no worker Push."""

    __tablename__ = "sent_alert_logs"

    alert_key: Mapped[str] = mapped_column(String(255), primary_key=True)
    endpoint: Mapped[str] = mapped_column(String(500), index=True, nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    sent_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class BroadcastOverride(Base):
    """Curadoria semanal de canais 'Onde Assistir' no Brasil por game_id."""

    __tablename__ = "broadcast_overrides"

    game_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    providers_json: Mapped[str] = mapped_column(Text, nullable=False)
    custom_note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
