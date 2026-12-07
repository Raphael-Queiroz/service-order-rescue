from concurrent.futures import ThreadPoolExecutor
from ipaddress import ip_address
from threading import Barrier

import psycopg
import pytest
from starlette.requests import Request

from app.config import get_settings
from app.limits import client_address
from tests.conftest import login


def test_forwarded_address_requires_trust():
    first, second = str(ip_address(1)), str(ip_address(2))
    headers = [(b"x-forwarded-for", f"{first}, {second}".encode())]
    scope = {"type": "http", "client": ("peer.test", 0), "headers": headers}
    assert client_address(Request(scope), False) == "peer.test"
    assert client_address(Request(scope), True) == first
    scope["headers"] = [*headers, (b"cf-connecting-ip", second.encode())]
    assert client_address(Request(scope), True) == second


@pytest.mark.parametrize(
    ("action", "limit"), [("read", 60), ("write", 20), ("upload", 10), ("login", 20)]
)
def test_rate_windows_and_retry_after(api, database_url, monkeypatch, action, limit):
    login(api, "technician" if action == "upload" else "reception")
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    get_settings.cache_clear()

    def request():
        if action == "login":
            return api.post("/api/auth/login", json={"role": "reception"})
        if action == "read":
            return api.get("/api/orders")
        if action == "write":
            return api.post("/api/orders", json={})
        return api.put("/api/orders/1042/photo")

    expected = 422 if action in ("write", "upload") else 200
    assert request().status_code == expected
    with psycopg.connect(database_url) as conn:
        assert conn.execute("SELECT count FROM rate_limits").fetchone() == (1,)
        conn.execute("UPDATE rate_limits SET count = %s", (limit - 1,))
    assert request().status_code == expected
    result = request()
    assert result.status_code == 429 and 1 <= int(result.headers["Retry-After"]) <= 60
    assert result.json() == {"message": "Too many requests. Please try again later."}
    with psycopg.connect(database_url) as conn:
        conn.execute("UPDATE rate_limits SET window_start = now() - interval '1 minute'")
    assert request().status_code == expected


def test_simultaneous_reads_share_one_remaining_request(api, database_url, monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    get_settings.cache_clear()
    assert api.get("/api/orders").status_code == 200
    with psycopg.connect(database_url) as conn:
        conn.execute("UPDATE rate_limits SET count=59")
    gate = Barrier(2)

    def read(_):
        gate.wait(timeout=5)
        return api.get("/api/orders").status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(read, range(2))) == [200, 429]


def test_public_health_check_is_rate_limited(api, database_url, monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    get_settings.cache_clear()
    assert api.get("/api/health").status_code == 200
    with psycopg.connect(database_url) as conn:
        assert conn.execute("SELECT count FROM rate_limits").fetchone() == (1,)
        conn.execute("UPDATE rate_limits SET count = 60")
    assert api.get("/api/health").status_code == 429
    # The container probe is only reachable inside the private network and stays unlimited.
    assert api.get("/health").status_code == 200
