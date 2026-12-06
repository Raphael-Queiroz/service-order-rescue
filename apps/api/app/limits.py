import hashlib
from ipaddress import ip_address

import psycopg
from fastapi import Request

from app.db import CONNECT_TIMEOUT_SECONDS
from app.errors import OrderError

PER_MINUTE = {"read": 60, "write": 20, "upload": 10, "login": 20}


def client_address(request: Request, trust_proxy: bool) -> str:
    if trust_proxy:
        for name in ("cf-connecting-ip", "x-forwarded-for"):
            candidate = request.headers.get(name, "").partition(",")[0].strip()
            try:
                return str(ip_address(candidate))
            except ValueError:
                continue
    return request.client.host if request.client else "unknown"


def check_rate(database_url: str, action: str, address: str) -> None:
    limit = PER_MINUTE[action]
    bucket = f"{action}:{hashlib.sha256(address.encode()).hexdigest()}"
    # Count the request even if the subsequent order transaction rolls back.
    with psycopg.connect(
        database_url, autocommit=True, connect_timeout=CONNECT_TIMEOUT_SECONDS
    ) as conn:
        count, retry = conn.execute(
            """
            INSERT INTO rate_limits AS r (bucket, window_start, count)
            VALUES (%s, statement_timestamp(), 1)
            ON CONFLICT (bucket) DO UPDATE SET
                window_start = CASE
                    WHEN r.window_start <= EXCLUDED.window_start - interval '1 minute'
                    THEN EXCLUDED.window_start ELSE r.window_start END,
                count = CASE WHEN r.window_start <= EXCLUDED.window_start - interval '1 minute'
                    THEN 1 ELSE least(r.count + 1, %s) END
            RETURNING count, ceil(extract(epoch FROM
                window_start + interval '1 minute' - clock_timestamp()))::int
        """,
            (bucket, limit + 1),
        ).fetchone()
    if count > limit:
        raise OrderError(
            429,
            "Too many requests. Please try again later.",
            headers={"Retry-After": str(max(1, min(60, retry)))},
        )


def rate_action(path: str, method: str) -> str | None:
    if path == "/api/auth/login":
        return "login"
    if path.startswith("/api/orders"):
        if method == "GET":
            return "read"
        return "upload" if method == "PUT" else "write"
    return None
