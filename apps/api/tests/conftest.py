import os
from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from app.config import get_settings
from app.main import app
from app.manage import migrate


def pytest_addoption(parser):
    parser.addoption("--require-postgres", action="store_true", help="Require PostgreSQL tests")


@pytest.fixture(autouse=True)
def isolated_settings(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://test-host/test-db")
    monkeypatch.delenv("SEED_ON_EMPTY", raising=False)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture
def database_url(request):
    base_url = os.environ.get("TEST_DATABASE_URL")
    if not base_url:
        if request.config.getoption("--require-postgres"):
            pytest.fail("Set TEST_DATABASE_URL to the isolated PostgreSQL test database.")
        pytest.skip("TEST_DATABASE_URL is unset")
    schema = "test_order_" + uuid4().hex
    with psycopg.connect(base_url, autocommit=True, connect_timeout=3) as admin:
        admin.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        try:
            url = make_conninfo(base_url, options=f"-c search_path={schema}")
            migrate(url)
            yield url
        finally:
            admin.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))


@pytest.fixture
def api(database_url, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", database_url)
    with TestClient(app) as client:
        yield client
