"""Configurações da aplicação carregadas via variáveis de ambiente."""

from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Gridiron Hub API"
    app_version: str = "0.1.0"
    database_url: str = "sqlite+aiosqlite:///./nfl_app.db"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    espn_timeout_seconds: float = 12.0
    gemini_api_key: str = ""
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:admin@gridironhub.local"
    jwt_secret_key: str = "dev-insecure-change-me-in-production"
    jwt_expire_minutes: int = 60 * 24 * 7
    admin_api_key: str = ""
    admin_emails: str = ""
    enable_scheduler: bool = True

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def admin_emails_set(self) -> set[str]:
        return {e.strip().lower() for e in self.admin_emails.split(",") if e.strip()}

    @property
    def sqlalchemy_database_url(self) -> str:
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            return "postgresql+asyncpg://" + url[len("postgres://") :]
        if url.startswith("postgresql://"):
            return "postgresql+asyncpg://" + url[len("postgresql://") :]
        return url


@lru_cache
def get_settings() -> Settings:
    return Settings()
