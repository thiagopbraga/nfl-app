"""Configuração assíncrona do banco SQLite via SQLAlchemy 2.0."""

from collections.abc import AsyncGenerator
from sqlalchemy import String, text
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

    # Transação separada: o modelo User já inclui is_admin, então em bancos novos o ALTER falha. Se rodasse no mesmo begin() do create_all, o Postgres abortaria a transação e desfaria as tabelas.
    try:
        async with engine.begin() as conn:
            await conn.execute(
                text("ALTER TABLE users ADD COLUMN is_admin BOOLEAN NOT NULL DEFAULT FALSE")
            )
    except Exception:
        # Coluna já existe em bancos novos ou já migrados
        pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependência FastAPI para injetar sessão assíncrona."""
    async with AsyncSessionLocal() as session:
        yield session
