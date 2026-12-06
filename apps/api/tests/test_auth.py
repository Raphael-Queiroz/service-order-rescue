import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import auth
from app.config import get_settings
from app.main import app


@pytest.mark.parametrize("secret", [None, "", "short"])
def test_startup_requires_session_key(monkeypatch, secret):
    if secret is None:
        monkeypatch.delenv("SESSION_SECRET")
    else:
        monkeypatch.setenv("SESSION_SECRET", secret)
    with pytest.raises(ValidationError), TestClient(app):
        pass


def test_session_cookie_lifecycle(monkeypatch):
    monkeypatch.setenv("COOKIE_SECURE", "true")
    with TestClient(app, base_url="https://workshop.test") as client:
        assert client.get("/api/auth/me").json() == {"role": None}
        assert client.post("/api/auth/login", json={"role": "other"}).status_code == 422
        response = client.post("/api/auth/login", json={"role": "technician"})
        assert response.json() == {"role": "technician"}
        cookie = response.headers["set-cookie"].lower()
        for attr in ("httponly", "secure", "max-age=43200", "samesite=lax", "path=/"):
            assert attr in cookie
        assert client.get("/api/auth/me").json() == response.json()
        token = client.cookies.get(auth.COOKIE)
        client.cookies.clear()
        client.cookies.set(auth.COOKIE, token + "x")
        assert client.get("/api/orders").status_code == 401
        with monkeypatch.context() as clock:
            clock.setattr(auth.time, "time", lambda: 1000)
            expired = auth.issue("reception", get_settings())
        client.cookies.set(auth.COOKIE, expired)
        assert client.get("/api/auth/me").json() == {"role": None}
        assert client.get("/api/orders").status_code == 401
        client.cookies.clear()
        client.post("/api/auth/login", json={"role": "reception"})
        logout = client.post("/api/auth/logout")
        assert logout.json() == {"role": None}
        assert "max-age=0" in logout.headers["set-cookie"].lower()
        assert auth.COOKIE not in client.cookies


@pytest.mark.parametrize(
    ("method", "path", "denied"),
    [
        ("GET", "", ""),
        ("GET", "/1042", ""),
        ("GET", "/1042/photo", ""),
        ("POST", "", "technician"),
        ("GET", "/1042/report.pdf", "technician"),
        ("POST", "/1042/start", "reception"),
        ("PATCH", "/1042", "reception"),
        ("PUT", "/1042/photo", "reception"),
        ("POST", "/1042/complete", "reception"),
    ],
)
def test_order_access_precedes_body_and_database(method, path, denied):
    with TestClient(app) as client:
        url = "/api/orders" + path
        response = client.request(method, url)
        assert response.status_code == 401 and response.json() == {
            "message": "Choose a demo role to continue."
        }
        if denied:
            client.post("/api/auth/login", json={"role": denied})
            response = client.request(method, url)
            assert response.status_code == 403
            assert response.json() == {"message": "Your role cannot perform this action."}


def test_mutation_origin_and_referer(monkeypatch):
    with TestClient(app) as client:

        def login(headers):
            return client.post("/api/auth/login", json={"role": "reception"}, headers=headers)

        assert login({"Origin": "http://testserver"}).status_code == 200
        assert login({"Referer": "http://testserver/orders/1042"}).status_code == 200
        assert (
            login({"Origin": "https://testserver", "Referer": "http://testserver/"}).status_code
            == 403
        )
        assert client.post("/api/auth/logout", headers={"Origin": "null"}).status_code == 403
        assert client.get("/api/auth/me").json() == {"role": "reception"}
        headers = {
            "Origin": "https://workshop.test",
            "X-Forwarded-Host": "workshop.test",
            "X-Forwarded-Proto": "https",
        }
        assert login(headers).status_code == 403
        monkeypatch.setenv("TRUST_PROXY", "true")
        get_settings.cache_clear()
        assert login(headers).status_code == 200
        monkeypatch.setenv("ALLOWED_ORIGINS", "https://desk.test, https://other.test")
        get_settings.cache_clear()
        assert login(headers).status_code == 403
        assert login({"Origin": "https://desk.test:443"}).status_code == 200
