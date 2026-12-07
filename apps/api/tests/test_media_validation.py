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
from tests.conftest import login


@pytest.fixture
def client():
    app.dependency_overrides[connection] = lambda: None
    with TestClient(app) as client:
        login(client, "technician")
        yield client
    app.dependency_overrides.pop(connection)


@pytest.mark.parametrize("number", [0, 2147483648])
def test_order_number_bounds(client, number):
    base = f"/api/orders/{number}"
    image = BytesIO()
    Image.new("RGB", (1, 1)).save(image, "PNG")
    requests = [
        ("GET", "", {}),
        ("POST", "/start", {"json": {"version": 1, "technician_name": "Rafael Nunes"}}),
        ("PATCH", "", {"json": {"version": 1, "work_performed": "Started"}}),
        (
            "POST",
            "/complete",
            {
                "json": {
                    "version": 1,
                    "work_performed": "Done",
                    "print_test_done": True,
                    "test_result": "Passed",
                }
            },
        ),
        (
            "PUT",
            "/photo",
            {"data": {"version": "1"}, "files": {"file": ("photo.png", image.getvalue())}},
        ),
        ("GET", "/photo", {}),
        ("GET", "/report.pdf", {}),
    ]
    for method, suffix, kwargs in requests:
        if suffix == "/report.pdf":
            login(client, "reception")
        response = client.request(method, base + suffix, **kwargs)
        assert response.status_code == 422
        assert "number" in response.json()["fields"]


def test_blank_issue_returns_field_error(client):
    login(client, "reception")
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
    fields = response.json()["fields"]
    assert set(fields) == {"work_performed", "print_test_done", "test_result"}
    assert fields["print_test_done"] == "Confirm that the verification test was completed."


def test_photo_invalid_and_oversized(client):
    def upload(data):
        return client.put(
            "/api/orders/1042/photo",
            data={"version": "2"},
            files={"file": ("photo.jpg", data, "image/jpeg")},
        )

    assert upload(b"invalid").status_code == 415
    assert upload(b"x" * (2 * 1024 * 1024 + 1)).status_code == 413


def test_photo_pixel_warning_and_encoded_size(client, monkeypatch):
    from app import photo

    image = BytesIO()
    Image.new("RGB", (4, 4)).save(image, format="JPEG", quality=1)

    def upload():
        return client.put(
            "/api/orders/1042/photo",
            data={"version": "1"},
            files={"file": ("photo.jpg", image.getvalue())},
        )

    with monkeypatch.context() as patch:
        patch.setattr(Image, "MAX_IMAGE_PIXELS", 12)
        assert upload().status_code == 415
    monkeypatch.setattr(photo, "MAX_BYTES", len(image.getvalue()))
    assert upload().status_code == 413


@pytest.mark.parametrize("format_", ["JPEG", "PNG"])
def test_valid_photo_reaches_mutation(client, monkeypatch, format_):
    from app import order_files

    stream = BytesIO()
    exif = Image.Exif()
    exif[274] = 6
    exif[34853] = {1: "N", 2: (10, 0, 0)}
    Image.new("RGB", (3, 4), "green").save(
        stream, format=format_, exif=exif, icc_profile=b"profile"
    )
    data = stream.getvalue() + b"extra bytes after image"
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
    monkeypatch.setattr(order_files, "check_edit", lambda *args: {"has_photo": True})

    def update(_conn, number, fields):
        assert number == 1042
        assert fields["photo_content_type"] == "image/" + format_.lower()
        cleaned = fields["photo_bytes"]
        assert b"extra bytes after image" not in cleaned
        with Image.open(BytesIO(cleaned)) as image:
            assert image.size == (4, 3)
            assert not image.getexif()
            assert "icc_profile" not in image.info
        return detail

    monkeypatch.setattr(order_files, "update_order", update)
    response = client.put(
        "/api/orders/1042/photo",
        data={"version": "2"},
        files={"file": ("café", data, "application/octet-stream")},
    )
    assert response.status_code == 200
    assert response.json()["version"] == 3


@pytest.mark.parametrize("photo_size", [None, (1200, 240), (100, 600)])
def test_report_wraps_and_preserves_utf8_accents(photo_size):
    date = datetime(2026, 12, 5, 12, 30, tzinfo=UTC)
    photo = BytesIO()
    if photo_size:
        Image.new("RGB", photo_size, "green").save(photo, format="PNG")
    report = make_report(
        {
            "number": 1042,
            "customer_name": "Horizon Stationery",
            "equipment": "Laser printer",
            "reported_issue": (
                "The paper jams on the second page at our São Paulo office.\n" * 30
            ).strip(),
            "work_performed": "Replaced the feed roller",
            "test_result": "Five pages printed without a jam",
            "technician_name": "Rafael Nunes",
            "created_at": date,
            "completed_at": date,
            "photo_bytes": photo.getvalue() or None,
        }
    )
    pdf = PdfReader(BytesIO(report))
    assert len(pdf.pages) > 1
    text = " ".join(" ".join(page.extract_text().split()) for page in pdf.pages)
    for phrase in (
        "Ipe Repair Workshop",
        "Service report #1042",
        "at our São Paulo office.",
        "Replaced the feed roller",
        "Five pages printed without a jam",
        "Verification test result",
        "05/12/2026 at 09:30",
    ):
        assert phrase in text
    photo_pages = [page for page in pdf.pages if list(page.images)]
    caption = "Photo attached during bench service."
    assert (
        text.count("Order photo")
        == text.count(caption)
        == len(photo_pages)
        == int(bool(photo_size))
    )
    if photo_size:
        (page,) = photo_pages
        assert "Order photo" in page.extract_text() and caption in page.extract_text()
        assert page.images[0].image.size == photo_size
        # The matrix preceding the image draw specifies its displayed width and height.
        matrices = []

        def visit(op, args, cm, tm):
            if op == b"Do":
                matrices.append((cm[0], cm[3]))

        page.extract_text(visitor_operand_before=visit)
        ((width, height),) = matrices
        assert 0 < width <= 487 and 0 < height <= 220
        assert width / height == pytest.approx(photo_size[0] / photo_size[1], rel=0.00001)
    if destination := os.environ.get("REPORT_SAMPLE_PATH"):
        Path(destination).write_bytes(report)


def test_report_tags_headings_and_attached_photo():
    date = datetime(2026, 12, 5, 12, 30, tzinfo=UTC)
    photo = BytesIO()
    Image.new("RGB", (120, 80), "green").save(photo, format="PNG")
    report = make_report(
        {
            "number": 1077,
            "customer_name": "Horizon Stationery",
            "equipment": "Oscilloscope",
            "reported_issue": "The signal trace drops out.",
            "work_performed": "Replaced the input connector.",
            "test_result": "The trace stayed stable during verification.",
            "technician_name": "Rafael Nunes",
            "created_at": date,
            "completed_at": date,
            "photo_bytes": photo.getvalue(),
        }
    )

    pdf = PdfReader(BytesIO(report), strict=True)
    root = pdf.root_object
    assert root["/Lang"] == "en"
    assert root["/MarkInfo"]["/Marked"].value is True
    (document_ref,) = root["/StructTreeRoot"]["/K"]
    document = document_ref.get_object()
    assert document["/S"] == "/Document"
    elements = [ref.get_object() for ref in document["/K"]]
    assert [element["/S"] for element in elements[:4]] == ["/H1", "/P", "/H2", "/P"]
    (figure,) = [element for element in elements if element["/S"] == "/Figure"]
    assert figure["/Alt"] == "Attached service photo for Oscilloscope, order #1077"
    (photo_page,) = [page for page in pdf.pages if list(page.images)]
    (photo_content,) = figure["/K"]
    assert photo_content.raw_get("/Pg") == photo_page.indirect_reference
