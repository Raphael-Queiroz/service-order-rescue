from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier

import psycopg
from PIL import Image

from app.config import get_settings
from app.manage import seed
from tests.conftest import login


def test_filtered_pagination_and_bounds(api, database_url):
    seed(database_url)
    with psycopg.connect(database_url) as conn:
        conn.execute("""INSERT INTO service_orders (customer_name,equipment,reported_issue)
            SELECT 'Test shop', 'Printer', 'Paper jam' FROM generate_series(1, 51)""")
    page = api.get("/api/orders")
    assert len(page.json()) == 50 and page.headers["X-Total-Count"] == "54"
    next_page = api.get("/api/orders?offset=50&limit=100")
    combined = page.json() + next_page.json()
    assert len(combined) == len({row["number"] for row in combined}) == 54
    assert set(combined[0]) == {
        "number",
        "customer_name",
        "equipment",
        "reported_issue",
        "status",
        "updated_at",
    }
    for offset in (1, 100, 2**64):
        empty = api.get(f"/api/orders?status=completed&limit=1&offset={offset}")
        assert empty.json() == [] and empty.headers["X-Total-Count"] == "1"
    for query in ("limit=0", "limit=101", "offset=-1"):
        assert api.get("/api/orders?" + query).status_code == 422


def race(operation, inputs):
    gate = Barrier(2)

    def call(item):
        gate.wait(timeout=5)
        return operation(item)

    with ThreadPoolExecutor(max_workers=2) as pool:
        return list(pool.map(call, inputs))


def test_concurrent_order_capacity(api, monkeypatch):
    monkeypatch.setenv("MAX_ORDERS", "1")
    get_settings.cache_clear()

    def create(customer):
        return api.post(
            "/api/orders",
            json={"customer_name": customer, "equipment": "Printer", "reported_issue": "Jam"},
        )

    responses = race(create, ["Shop A", "Shop B"])
    assert sorted(r.status_code for r in responses) == [201, 409]
    assert next(r for r in responses if r.status_code == 409).json() == {
        "message": "The demo order limit has been reached. Demo records reset daily."
    }
    assert api.get("/api/orders").headers["X-Total-Count"] == "1"


def test_concurrent_photo_capacity_and_replacement(api, database_url, monkeypatch):
    seed(database_url)
    monkeypatch.setenv("MAX_PHOTOS", "1")
    get_settings.cache_clear()
    login(api, "technician")
    started = api.post(
        "/api/orders/1042/start", json={"version": 1, "technician_name": "Rafael Nunes"}
    )
    assert started.status_code == 200

    def upload(number, version, color):
        image = BytesIO()
        Image.new("RGB", (4, 3), color).save(image, format="PNG")
        return api.put(
            f"/api/orders/{number}/photo",
            data={"version": str(version)},
            files={"file": ("bench.png", image.getvalue(), "image/png")},
        )

    def add(number):
        version = api.get(f"/api/orders/{number}").json()["version"]
        return upload(number, version, "red")

    results = race(add, [1041, 1042])
    assert sorted(r.status_code for r in results) == [200, 409]
    assert next(r for r in results if r.status_code == 409).json() == {
        "message": "The demo photo limit has been reached. Demo records reset daily."
    }
    saved = next(r for r in results if r.status_code == 200).json()
    assert upload(saved["number"], saved["version"], "blue").status_code == 200
    photo = api.get(f"/api/orders/{saved['number']}/photo")
    assert Image.open(BytesIO(photo.content)).getpixel((0, 0)) == (0, 0, 255)
