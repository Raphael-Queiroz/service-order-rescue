from typing import Annotated

from fastapi import Depends, Response

from app.config import Config
from app.errors import OrderError
from app.orders import DETAIL, Database, OrderNumber, check_edit, existing, router, update_order
from app.photo import MAX_FORM_BYTES, PhotoUpload, read_photo
from app.report import make_report
from app.schemas import OrderDetail


@router.put("/{number}/photo", response_model=OrderDetail, max_body_size=MAX_FORM_BYTES)
def put_photo(
    number: OrderNumber,
    photo: Annotated[PhotoUpload, Depends(read_photo)],
    conn: Database,
    settings: Config,
):
    row = check_edit(conn, number, photo.version, "in_progress")
    if not row["has_photo"]:
        conn.execute("SELECT pg_advisory_xact_lock(10420003)")
        total = conn.execute(
            "SELECT count(*) AS total FROM service_orders WHERE photo_bytes IS NOT NULL"
        ).fetchone()["total"]
        if total >= settings.max_photos:
            raise OrderError(
                409, "The demo photo limit has been reached. Demo records reset daily."
            )
    return update_order(
        conn, number, {"photo_bytes": photo.data, "photo_content_type": photo.content_type}
    )


@router.get("/{number}/photo")
def get_photo(number: OrderNumber, conn: Database):
    row = existing(
        conn.execute(
            "SELECT photo_bytes, photo_content_type FROM service_orders WHERE number = %s",
            (number,),
        ).fetchone()
    )
    if row["photo_bytes"] is None:
        raise OrderError(404, "This order has no photo.")
    return Response(
        row["photo_bytes"],
        media_type=row["photo_content_type"],
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"},
    )


@router.get("/{number}/report.pdf")
def get_report(number: OrderNumber, conn: Database):
    order = existing(
        conn.execute(
            f"SELECT {DETAIL}, photo_bytes FROM service_orders WHERE number = %s", (number,)
        ).fetchone()
    )
    if order["status"] != "completed":
        raise OrderError(409, "Complete the order to download its report.")
    return Response(
        make_report(order),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="service-order-{number}.pdf"'},
    )
