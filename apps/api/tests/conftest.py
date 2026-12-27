"""Test setup: a dedicated Postgres database (PAPERSIGNAL_TEST_DATABASE_URL), migrated with
Alembic from scratch for the session, and a throwaway storage directory."""
from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

import pytest

API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR))

TEST_DB = os.environ.get("PAPERSIGNAL_TEST_DATABASE_URL", "postgresql+psycopg://papersignal:papersignal@localhost:5432/papersignal_test")
os.environ["PAPERSIGNAL_DATABASE_URL"] = TEST_DB
os.environ["PAPERSIGNAL_STORAGE_DIR"] = tempfile.mkdtemp(prefix="ps-test-storage-")
os.environ["PAPERSIGNAL_SECRET_KEY"] = "test-secret-key-that-is-long-enough-123456"
os.environ["PAPERSIGNAL_ENV"] = "test"
os.environ["PAPERSIGNAL_AUTH_RATE_LIMIT_PER_MINUTE"] = "1000"
os.environ["PAPERSIGNAL_RATE_LIMIT_PER_MINUTE"] = "100000"
os.environ["PAPERSIGNAL_ADMIN_EMAILS"] = '["admin@example.com"]'


@pytest.fixture(scope="session", autouse=True)
def database():
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import create_engine, text

    eng = create_engine(TEST_DB)
    with eng.begin() as c:
        c.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))
    eng.dispose()
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(API_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", TEST_DB)
    command.upgrade(cfg, "head")
    from papersignal.config import get_settings
    from papersignal.db import reset_engine

    get_settings.cache_clear()
    reset_engine()
    yield


@pytest.fixture()
def app():
    from papersignal.main import create_app
    from papersignal.security import limiter

    limiter.reset()
    return create_app()


class Client:
    """TestClient wrapper that sends the double-submit CSRF header on writes."""

    def __init__(self, app):
        from fastapi.testclient import TestClient

        self.c = TestClient(app)

    def _h(self, kw):
        tok = self.c.cookies.get("ps_csrf")
        if tok:
            kw.setdefault("headers", {})["x-csrf-token"] = tok
        return kw

    def get(self, url, **kw):
        return self.c.get(url, **kw)

    def post(self, url, **kw):
        return self.c.post(url, **self._h(kw))

    def put(self, url, **kw):
        return self.c.put(url, **self._h(kw))

    def patch(self, url, **kw):
        return self.c.patch(url, **self._h(kw))

    def delete(self, url, **kw):
        return self.c.request("DELETE", url, **self._h(kw))


_n = [0]


def make_user(app, email: str | None = None, password: str = "correct horse battery") -> Client:
    _n[0] += 1
    email = email or f"user{_n[0]}_{os.getpid()}@example.com"
    c = Client(app)
    r = c.post("/api/auth/signup", json={"email": email, "password": password, "display_name": "Test", "accept_terms": True, "age_confirmation": "adult"})
    assert r.status_code in (200, 201), r.text
    c.email = email
    return c


@pytest.fixture()
def user(app):
    return make_user(app)


@pytest.fixture()
def other(app):
    return make_user(app)
