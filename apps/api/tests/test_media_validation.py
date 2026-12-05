import os
from datetime import UTC, datetime
from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfReader

from app.main import app
from app.orders import connection
from app.report import make_report


@pytest.fixture
def client():
    app.dependency_overrides[connection] = lambda: None
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.pop(connection)


def test_blank_issue_returns_field_error(client):
    response = client.post(
        "/api/orders",
        json={"customer_name": "A", "equipment": "B", "reported_issue": " \n\t "},
    )
    assert response.status_code == 422
    assert "reported_issue" in response.json()["fields"]


def test_incomplete_form_returns_field_errors(client):
    response = client.post(
        "/api/orders/1042/complete",
        json={"version": 1, "work_performed": "", "print_test_done": False, "test_result": ""},
    )
    assert response.status_code == 422
    assert set(response.json()["fields"]) == {"work_performed", "print_test_done", "test_result"}


def test_photo_invalid_and_oversized(client):
    def upload(data):
        return client.put(
            "/api/orders/1042/photo",
            data={"version": "2"},
            files={"file": ("photo.jpg", data, "image/jpeg")},
        )

    assert upload(b"invalid").status_code == 415
    assert upload(b"x" * (2 * 1024 * 1024 + 1)).status_code == 413


@pytest.mark.parametrize("format_", ["JPEG", "PNG"])
def test_valid_photo_reaches_mutation(client, monkeypatch, format_):
    from app import order_files

    stream = BytesIO()
    Image.new("RGB", (3, 4), "green").save(stream, format=format_)
    data = stream.getvalue()
    detail = {
        "number": 1042,
        "customer_name": "A",
        "equipment": "B",
        "reported_issue": "C",
        "status": "in_progress",
        "technician_name": "Rafael Nunes",
        "work_performed": "",
        "print_test_done": False,
        "test_result": "",
        "has_photo": True,
        "created_at": datetime.now(UTC),
        "updated_at": datetime.now(UTC),
        "started_at": datetime.now(UTC),
        "completed_at": None,
        "version": 3,
    }
    monkeypatch.setattr(order_files, "check_edit", lambda *args: None)

    def update(_conn, number, fields):
        assert number == 1042
        assert fields == {"photo_bytes": data, "photo_content_type": "image/" + format_.lower()}
        return detail

    monkeypatch.setattr(order_files, "update_order", update)
    response = client.put(
        "/api/orders/1042/photo",
        data={"version": "2"},
        files={"file": ("demo", data, "application/octet-stream")},
    )
    assert response.status_code == 200
    assert response.json()["version"] == 3


def test_report_wraps_and_preserves_accents():
    date = datetime(2026, 12, 5, 12, 30, tzinfo=UTC)
    report = make_report(
        {
            "number": 1042,
            "customer_name": "Papelaria Horizonte",
            "equipment": "Impressora laser",
            "reported_issue": (
                "O papel trava na segunda página. A impressão falha em São Paulo.\n" * 30
            ).strip(),
            "work_performed": "Rolete de alimentação substituído",
            "test_result": "Cinco páginas impressas sem travamento",
            "technician_name": "Rafael Nunes",
            "created_at": date,
            "completed_at": date,
        }
    )
    pdf = PdfReader(BytesIO(report))
    assert len(pdf.pages) > 1
    text = " ".join(" ".join(page.extract_text().split()) for page in pdf.pages)
    for phrase in (
        "Oficina Ipê",
        "Service report #1042",
        "impressão falha em São Paulo",
        "Rolete de alimentação substituído",
        "Cinco páginas impressas sem travamento",
        "05/12/2026 at 09:30",
    ):
        assert phrase in text
    if destination := os.environ.get("REPORT_SAMPLE_PATH"):
        Path(destination).write_bytes(report)
