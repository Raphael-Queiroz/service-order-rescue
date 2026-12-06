from collections.abc import Iterator
from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends, Path, Query, Response
from psycopg import sql
from psycopg.rows import dict_row

from app.auth import DemoRoute
from app.config import Config
from app.db import CONNECT_TIMEOUT_SECONDS
from app.errors import OrderError
from app.schemas import (
    CompleteOrder,
    CreateOrder,
    OrderDetail,
    OrderSummary,
    SaveProgress,
    StartOrder,
    Status,
)

router = APIRouter(prefix="/api/orders", tags=["orders"], route_class=DemoRoute)
SUMMARY = "number, customer_name, equipment, reported_issue, status, updated_at"
DETAIL = (
    SUMMARY
    + """,
    technician_name, work_performed, print_test_done,
    test_result, photo_content_type IS NOT NULL AS has_photo,
    created_at, started_at, completed_at, version
"""
)


def connection(settings: Config) -> Iterator:
    with psycopg.connect(
        settings.database_url, row_factory=dict_row, connect_timeout=CONNECT_TIMEOUT_SECONDS
    ) as conn:
        conn.execute("SET TIME ZONE 'UTC'")
        yield conn


OrderNumber = Annotated[int, Path(ge=1, le=2147483647)]
Database = Annotated[psycopg.Connection, Depends(connection, scope="function")]


def existing(row):
    if row is None:
        raise OrderError(404, "Service order not found.")
    return row


def check_edit(conn, number: int, version: int, allowed: Status) -> dict:
    row = existing(
        conn.execute(
            """SELECT status, version, photo_bytes IS NOT NULL AS has_photo
               FROM service_orders WHERE number = %s FOR UPDATE""",
            (number,),
        ).fetchone()
    )
    if row["version"] != version:
        raise OrderError(409, "Someone else updated this order. Reload the page to continue.")
    if row["status"] != allowed:
        messages = {
            "open": "Service can only start on an open order.",
            "in_progress": "Only an order in progress can be edited.",
        }
        raise OrderError(409, messages[allowed])
    return row


def update_order(conn, number: int, fields: dict, *, timestamp: str | None = None):
    # Only model-defined field names and internal timestamp columns reach this helper.
    assignments = [sql.SQL("{} = %s").format(sql.Identifier(name)) for name in fields]
    assignments += [sql.SQL("version = version + 1"), sql.SQL("updated_at = statement_timestamp()")]
    if timestamp:
        assignments.append(sql.SQL("{} = statement_timestamp()").format(sql.Identifier(timestamp)))
    return conn.execute(
        sql.SQL("UPDATE service_orders SET {} WHERE number = %s RETURNING {}").format(
            sql.SQL(", ").join(assignments), sql.SQL(DETAIL)
        ),
        (*fields.values(), number),
    ).fetchone()


@router.get("", response_model=list[OrderSummary])
def list_orders(
    conn: Database,
    response: Response,
    status: Status | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    # One snapshot supplies both the page and its total, even beyond the last row.
    rows = conn.execute(
        f"""
        WITH filtered AS (
            SELECT {SUMMARY} FROM service_orders WHERE (%s::text IS NULL OR status = %s)
        ), page AS (
            SELECT * FROM filtered ORDER BY updated_at DESC, number DESC LIMIT %s OFFSET %s
        )
        SELECT totals.total, page.* FROM (SELECT count(*) AS total FROM filtered) totals
        LEFT JOIN page ON true ORDER BY page.updated_at DESC, page.number DESC
    """,
        (status, status, limit, min(offset, 2**63 - 1)),
    ).fetchall()
    response.headers["X-Total-Count"] = str(rows[0]["total"])
    response.headers["Cache-Control"] = "no-store"
    return [row for row in rows if row["number"] is not None]


@router.post("", response_model=OrderDetail, status_code=201)
def create_order(body: CreateOrder, conn: Database, settings: Config):
    conn.execute("SELECT pg_advisory_xact_lock(10420002)")
    if (
        conn.execute("SELECT count(*) AS total FROM service_orders").fetchone()["total"]
        >= settings.max_orders
    ):
        raise OrderError(409, "The demo order limit has been reached. Demo records reset daily.")
    return conn.execute(
        f"""INSERT INTO service_orders (customer_name, equipment, reported_issue)
            VALUES (%s, %s, %s) RETURNING {DETAIL}""",
        (body.customer_name, body.equipment, body.reported_issue),
    ).fetchone()


@router.get("/{number}", response_model=OrderDetail)
def get_order(number: OrderNumber, conn: Database):
    return existing(
        conn.execute(f"SELECT {DETAIL} FROM service_orders WHERE number = %s", (number,)).fetchone()
    )


@router.post("/{number}/start", response_model=OrderDetail)
def start_order(number: OrderNumber, body: StartOrder, conn: Database):
    check_edit(conn, number, body.version, "open")
    return update_order(
        conn,
        number,
        {"status": "in_progress", "technician_name": body.technician_name},
        timestamp="started_at",
    )


@router.patch("/{number}", response_model=OrderDetail)
def save_progress(number: OrderNumber, body: SaveProgress, conn: Database):
    check_edit(conn, number, body.version, "in_progress")
    fields = body.model_dump(exclude={"version"}, exclude_unset=True)
    if not fields:
        return get_order(number, conn)
    return update_order(conn, number, fields)


@router.post("/{number}/complete", response_model=OrderDetail)
def complete_order(number: OrderNumber, body: CompleteOrder, conn: Database):
    check_edit(conn, number, body.version, "in_progress")
    fields = body.model_dump(exclude={"version"})
    fields["status"] = "completed"
    return update_order(conn, number, fields, timestamp="completed_at")
