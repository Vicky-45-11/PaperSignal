"""Runtime configuration. Every value can be overridden with a PAPERSIGNAL_* environment variable."""
from __future__ import annotations

import secrets
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="PAPERSIGNAL_", env_file=".env", extra="ignore")

    env: str = "development"
    database_url: str = "postgresql+psycopg://papersignal:papersignal@localhost:5432/papersignal"
    storage_dir: Path = Path(__file__).resolve().parents[1] / "var" / "storage"

    # Auth. In production SECRET_KEY must be set explicitly; a random per-process key
    # is only acceptable for local development (sessions die on restart).
    secret_key: str = ""
    access_token_minutes: int = 60 * 12
    cookie_secure: bool = False
    cookie_domain: str | None = None
    cors_origins: list[str] = ["http://localhost:3000"]
    # Direct peers whose X-Forwarded-For header is believed (the web server's address).
    trusted_proxies: list[str] = ["127.0.0.1", "::1"]

    # Upload + usage limits
    max_upload_mb: int = 20
    max_files_per_batch: int = 20
    max_documents_per_user: int = 200
    max_pages_per_document: int = 60
    rate_limit_per_minute: int = 120
    auth_rate_limit_per_minute: int = 10

    # Intelligence providers
    embedding_provider: str = "lsa-hash"  # lsa-hash | sbert
    sbert_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    llm_provider: str = "none"  # none | anthropic
    anthropic_api_key: str | None = None
    anthropic_model: str = "claude-opus-5-6"
    llm_timeout_s: float = 30.0
    llm_monthly_token_budget: int = 400_000

    # OCR
    ocr_enabled: bool = True
    ocr_language: str = "eng"

    # Worker
    job_max_attempts: int = 3
    job_timeout_s: int = 300
    worker_poll_s: float = 1.0

    # Admin bootstrap: comma separated emails that become admin on signup.
    admin_emails: list[str] = []

    def model_post_init(self, __context) -> None:
        if not self.secret_key:
            if self.env == "production":
                raise RuntimeError("PAPERSIGNAL_SECRET_KEY must be set (32+ characters) in production")
            self.secret_key = secrets.token_urlsafe(48)
        if self.env == "production" and len(self.secret_key) < 32:
            raise RuntimeError("PAPERSIGNAL_SECRET_KEY must be at least 32 characters in production")

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
