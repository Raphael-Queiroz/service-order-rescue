from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier

from PIL import Image
from pypdf import PdfReader

from app.manage import migrate, seed

CREATE = {
    "customer_name": "  Papelaria Horizonte  ",
    "equipment": "  Impressora laser  ",
    "reported_issue": "  O papel trava na segunda página  ",
}
COMPLETE = {
    "work_performed": "Rolete de alimentação substituído",
    "print_test_done": True,
    "test_result": "Cinco páginas impressas sem travamento",
}
LONG_ISSUE = "\n".join(["A impressão da segunda página trava. Situação em São Paulo."] * 32)


def create(api, **values):
    result = api.post("/api/orders", json={**CREATE, **values})
    assert result.status_code == 201, result.text
    return result.json()


def start(api, order):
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
    assert [order["number"] for order in api.get("/api/orders").json()] == [1042]
    response = api.post("/api/orders", json={**CREATE, "reported_issue": " \t "})
    assert response.status_code == 422
    assert "reported_issue" in response.json()["fields"]
    order = create(api)
    assert order["number"] > 1042 and order["version"] == 1
    assert order["customer_name"] == "Papelaria Horizonte"
    assert order["reported_issue"] == "O papel trava na segunda página"
    assert api.get("/api/orders?status=completed").json() == []
    assert [row["number"] for row in api.get("/api/orders?status=open").json()] == [
        order["number"],
        1042,
    ]
    assert api.get("/api/orders/2147483647").status_code == 404
    assert api.get(f"/api/orders/{order['number']}").json() == order
    started = start(api, api.get("/api/orders/1042").json())
    seed(database_url)
    assert api.get("/api/orders/1042").json() == started


def test_state_rules_and_pdf(api):
    order = create(api, reported_issue=LONG_ISSUE)
    number = order["number"]
    path = f"/api/orders/{number}"
    assert api.get(path + "/report.pdf").status_code == 409
    assert api.post(path + "/complete", json={**COMPLETE, "version": 1}).status_code == 409
    assert api.patch(path, json={"work_performed": "Aberta", "version": 1}).status_code == 409
    assert api.get(path).json() == order

    order = start(api, order)
    assert order["started_at"] and order["technician_name"] == "Rafael Nunes"
    assert order["version"] == 2
    assert (
        api.post(
            path + "/start", json={"version": 2, "technician_name": "Outro técnico"}
        ).status_code
        == 409
    )
    saved = api.patch(path, json={"work_performed": "Registro parcial", "version": 2})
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
    assert api.patch(path, json={"work_performed": "Novo", "version": 4}).status_code == 409
    assert api.get(path).json() == order
    response = api.get(path + "/report.pdf")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"] == f'attachment; filename="OS-{number}.pdf"'
    pdf = PdfReader(BytesIO(response.content))
    text = " ".join(" ".join(page.extract_text().split()) for page in pdf.pages)
    assert len(pdf.pages) > 1
    assert f"Service report #{number}" in text
    assert "A impressão da segunda página trava." in text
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
        results = list(pool.map(update, ["Troca de rolete", "Limpeza de rolete"]))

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
    assert photo.content == original and photo.headers["content-type"] == "image/png"
    assert upload(b"not an image", 3).status_code == 415
    assert upload(b"x" * (2 * 1024 * 1024 + 1), 3).status_code == 413
    assert api.get(photo_path).content == original
    assert api.get(path).json()["version"] == 3
    replacement = image_bytes("blue")
    assert upload(replacement, 3).json()["version"] == 4
    assert api.post(path + "/complete", json={**COMPLETE, "version": 3}).status_code == 409
    assert api.post(path + "/complete", json={**COMPLETE, "version": 4}).status_code == 200
    assert upload(original, 5).status_code == 409
    assert api.get(photo_path).content == replacement
