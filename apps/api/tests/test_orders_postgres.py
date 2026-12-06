from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier

import psycopg
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfReader

from app.config import get_settings
from app.main import app
from app.manage import migrate, reset, seed
from tests.conftest import login

CREATE = {
    "customer_name": "  Horizon Stationery  ",
    "equipment": "  Laser printer  ",
    "reported_issue": "  The paper jams on the second page.  ",
}
COMPLETE = {
    "work_performed": "Replaced the feed roller",
    "print_test_done": True,
    "test_result": "Five pages printed without a jam",
}
LONG_ISSUE = "\n".join(["The paper jams on the second page. Restarting does not help."] * 32)


def create(api, **values):
    login(api, "reception")
    result = api.post("/api/orders", json={**CREATE, **values})
    assert result.status_code == 201, result.text
    return result.json()


def start(api, order):
    login(api, "technician")
    result = api.post(
        f"/api/orders/{order['number']}/start",
        json={"version": order["version"], "technician_name": " Rafael Nunes "},
    )
    assert result.status_code == 200, result.text
    return result.json()


def test_migrate_seed_and_create(api, database_url):
    migrate(database_url)
    seed(database_url)
    seed(database_url)
    summary = api.get("/api/orders").json()
    assert [(o["number"], o["customer_name"], o["equipment"], o["status"]) for o in summary] == [
        (1042, "Horizon Stationery", "Laser printer", "open"),
        (1041, "Beacon Coworking", "Dual-band Wi-Fi router", "in_progress"),
        (1040, "Northside Studio", "27-inch IPS monitor", "completed"),
    ]
    completed = api.get("/api/orders/1040").json()
    assert completed["technician_name"] == "Rafael Nunes"
    assert completed["print_test_done"] and completed["work_performed"] and completed["test_result"]
    active = api.get("/api/orders/1041").json()
    assert active["technician_name"] == "Rafael Nunes" and active["work_performed"]
    assert api.get("/api/orders/1042").json()["technician_name"] is None
    response = api.post("/api/orders", json={**CREATE, "reported_issue": " \t "})
    assert response.status_code == 422
    assert "reported_issue" in response.json()["fields"]
    order = create(api)
    assert order["number"] == 1043 and order["version"] == 1
    assert order["customer_name"] == "Horizon Stationery"
    assert order["reported_issue"] == "The paper jams on the second page."
    completed_orders = api.get("/api/orders?status=completed").json()
    assert [order["number"] for order in completed_orders] == [1040]
    assert [row["number"] for row in api.get("/api/orders?status=open").json()] == [
        order["number"],
        1042,
    ]
    assert api.get("/api/orders/2147483647").status_code == 404
    assert api.get(f"/api/orders/{order['number']}").json() == order
    started = start(api, api.get("/api/orders/1042").json())
    seed(database_url)
    assert api.get("/api/orders/1042").json() == started


def test_startup_seeds_only_an_empty_database(database_url, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", database_url)
    with TestClient(app) as client:
        login(client, "reception")
        assert client.get("/api/orders").json() == []
    monkeypatch.setenv("SEED_ON_EMPTY", "true")
    get_settings.cache_clear()
    with TestClient(app) as client:
        login(client, "reception")
        assert len(client.get("/api/orders").json()) == 3
        started = start(client, client.get("/api/orders/1042").json())
    with psycopg.connect(database_url) as conn:
        conn.execute("DELETE FROM service_orders WHERE number = 1040")
    with TestClient(app) as restarted:
        login(restarted, "reception")
        assert restarted.get("/api/orders/1040").status_code == 404
        assert restarted.get("/api/orders/1042").json() == started


def test_reset_restores_orders_sequence_and_active_rate_limits(api, database_url):
    seed(database_url)
    start(api, api.get("/api/orders/1042").json())
    assert create(api)["number"] == 1043
    with psycopg.connect(database_url) as conn:
        conn.execute("""INSERT INTO rate_limits VALUES
            ('recent', now(), 2), ('expired', now() - interval '2 minutes', 3)""")
    reset(database_url)
    assert [(o["number"], o["status"]) for o in api.get("/api/orders").json()] == [
        (1042, "open"),
        (1041, "in_progress"),
        (1040, "completed"),
    ]
    restored = api.get("/api/orders/1042").json()
    assert restored["version"] == 1 and restored["technician_name"] is None
    assert create(api)["number"] == 1043
    with psycopg.connect(database_url) as conn:
        assert conn.execute("SELECT bucket, count FROM rate_limits").fetchall() == [("recent", 2)]


def test_failed_reset_rolls_back_rows_and_sequence(api, database_url):
    created = create(api)
    with psycopg.connect(database_url) as conn:
        conn.execute("ALTER TABLE service_orders ADD CHECK (number <> 1040)")
    with pytest.raises(psycopg.errors.CheckViolation):
        reset(database_url)
    assert api.get(f"/api/orders/{created['number']}").json() == created
    assert create(api)["number"] == created["number"] + 1


def test_state_rules_and_pdf(api):
    order = create(api, reported_issue=LONG_ISSUE)
    number = order["number"]
    path = f"/api/orders/{number}"
    assert api.get(path + "/report.pdf").status_code == 409
    login(api, "technician")
    assert api.post(path + "/complete", json={**COMPLETE, "version": 1}).status_code == 409
    assert api.patch(path, json={"work_performed": "Open", "version": 1}).status_code == 409
    assert api.get(path).json() == order

    order = start(api, order)
    assert order["started_at"] and order["technician_name"] == "Rafael Nunes"
    assert order["version"] == 2
    assert (
        api.post(
            path + "/start", json={"version": 2, "technician_name": "Another technician"}
        ).status_code
        == 409
    )
    saved = api.patch(path, json={"work_performed": "Partial repair notes", "version": 2})
    assert saved.status_code == 200
    assert saved.json()["version"] == 3
    invalid = api.post(
        path + "/complete", json={**COMPLETE, "print_test_done": False, "version": 3}
    )
    assert invalid.status_code == 422
    assert "print_test_done" in invalid.json()["fields"]
    assert api.get(path).json() == saved.json()

    result = api.post(path + "/complete", json={**COMPLETE, "version": 3})
    assert result.status_code == 200
    order = result.json()
    assert all(order[field] == value for field, value in COMPLETE.items())
    assert order["completed_at"] and order["status"] == "completed" and order["version"] == 4
    assert api.patch(path, json={"work_performed": "New notes", "version": 4}).status_code == 409
    assert api.get(path).json() == order
    login(api, "reception")
    response = api.get(path + "/report.pdf")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert (
        response.headers["content-disposition"]
        == f'attachment; filename="service-order-{number}.pdf"'
    )
    pdf = PdfReader(BytesIO(response.content))
    text = " ".join(" ".join(page.extract_text().split()) for page in pdf.pages)
    assert len(pdf.pages) > 1
    assert f"Service report #{number}" in text
    assert "The paper jams on the second page." in text
    assert COMPLETE["test_result"] in text
    assert "Rafael Nunes" in text


def test_two_transactions_cannot_overwrite_same_version(api):
    order = start(api, create(api))
    path = f"/api/orders/{order['number']}"
    version = order["version"]
    gate = Barrier(2)

    def update(value):
        gate.wait(timeout=5)
        return value, api.patch(path, json={"version": version, "work_performed": value})

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(update, ["Replaced the roller", "Cleaned the roller"]))

    assert sorted(response.status_code for _, response in results) == [200, 409]
    winner = next(value for value, response in results if response.status_code == 200)
    saved = api.get(path).json()
    assert saved["work_performed"] == winner
    assert saved["version"] == version + 1


def test_photo_replacement_and_completed_state(api):
    order = start(api, create(api))
    path = f"/api/orders/{order['number']}"
    photo_path = path + "/photo"

    def upload(image, version):
        return api.put(
            photo_path,
            data={"version": str(version)},
            files={"file": ("photo.png", image, "image/png")},
        )

    def image_bytes(color):
        stream = BytesIO()
        Image.new("RGB", (4, 3), color).save(stream, format="PNG")
        return stream.getvalue()

    assert api.get(photo_path).status_code == 404
    original = image_bytes("green")
    response = upload(original, 2)
    assert response.status_code == 200
    assert response.json()["has_photo"] and response.json()["version"] == 3
    photo = api.get(photo_path)
    assert Image.open(BytesIO(photo.content)).getpixel((0, 0)) == (0, 128, 0)
    assert photo.headers["content-type"] == "image/png"
    assert photo.headers["x-content-type-options"] == "nosniff"
    assert photo.headers["cache-control"] == "no-store"
    assert upload(b"not an image", 3).status_code == 415
    assert upload(b"x" * (2 * 1024 * 1024 + 1), 3).status_code == 413
    assert api.get(photo_path).content == photo.content
    assert api.get(path).json()["version"] == 3
    replacement = image_bytes("blue")
    assert upload(replacement, 3).json()["version"] == 4
    assert api.post(path + "/complete", json={**COMPLETE, "version": 3}).status_code == 409
    assert api.post(path + "/complete", json={**COMPLETE, "version": 4}).status_code == 200
    login(api, "reception")
    report = api.get(path + "/report.pdf")
    assert report.status_code == 200
    pdf = PdfReader(BytesIO(report.content))
    (photo_page,) = [page for page in pdf.pages if list(page.images)]
    assert "Order photo" in photo_page.extract_text()
    assert photo_page.images[0].image.convert("RGB").getpixel((0, 0)) == (0, 0, 255)
    login(api, "technician")
    assert upload(original, 5).status_code == 409
    assert Image.open(BytesIO(api.get(photo_path).content)).getpixel((0, 0)) == (0, 0, 255)
