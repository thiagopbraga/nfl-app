"""Configuração assíncrona do banco SQLite via SQLAlchemy 2.0."""

from collections.abc import AsyncGenerator
from sqlalchemy import String
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.core.config import get_settings

settings = get_settings()

engine = create_async_engine(
    settings.sqlalchemy_database_url,
    echo=False,
    future=True,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    """Classe base declarativa para os modelos ORM."""


class AppMetadata(Base):
    """Tabela simples de metadados internos da aplicação."""

    __tablename__ = "app_metadata"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[str] = mapped_column(String(500), nullable=False)


async def init_db() -> None:
    """Cria as tabelas iniciais caso ainda não existam."""
    import app.models.entities  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependência FastAPI para injetar sessão assíncrona."""
    async with AsyncSessionLocal() as session:
        yield session
