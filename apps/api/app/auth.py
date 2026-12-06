import base64
import hashlib
import hmac
import json
import time
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Request, Response
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict
from starlette.concurrency import run_in_threadpool

from app.config import Config, Settings, get_settings
from app.errors import OrderError
from app.limits import check_rate, client_address, rate_action

Role = Literal["reception", "technician"]
COOKIE = "ipe_session"
LIFETIME = 12 * 60 * 60


def encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def signature(payload: str, settings: Settings) -> str:
    key = settings.session_secret.get_secret_value().encode()
    return encode(hmac.digest(key, payload.encode("ascii"), hashlib.sha256))


def issue(role: Role, settings: Settings) -> str:
    now = int(time.time())
    payload = encode(json.dumps({"role": role, "iat": now, "exp": now + LIFETIME}).encode())
    return f"{payload}.{signature(payload, settings)}"


def session_role(request: Request, settings: Settings) -> Role | None:
    token = request.cookies.get(COOKIE, "")
    if not token.isascii() or len(token) > 512:
        return None
    payload, _, mac = token.partition(".")
    if not hmac.compare_digest(signature(payload, settings), mac):
        return None
    try:
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        role, issued, expires = claims["role"], claims["iat"], claims["exp"]
    except (KeyError, TypeError, ValueError):
        return None
    if (
        role in ("reception", "technician")
        and type(issued) is int
        and type(expires) is int
        and issued <= time.time() < expires == issued + LIFETIME
    ):
        return role
    return None


def origin(value: str, *, referer: bool = False):
    try:
        url = urlsplit(value)
        if (
            url.scheme not in ("http", "https")
            or not url.hostname
            or url.username is not None
            or (not referer and (url.path not in ("", "/") or url.query or url.fragment))
        ):
            return None
        port = url.port if url.port is not None else (443 if url.scheme == "https" else 80)
        return url.scheme, url.hostname, port
    except ValueError:
        return None


def check_origin(request: Request, settings: Settings) -> None:
    headers = request.headers
    supplied = headers.get("origin")
    if supplied is None and "referer" not in headers:
        return
    actual = origin(
        supplied if supplied is not None else headers["referer"], referer=supplied is None
    )
    if settings.allowed_origins.strip():
        allowed = [origin(item.strip()) for item in settings.allowed_origins.split(",")]
    else:
        scheme, host = request.url.scheme, headers.get("host", "")
        if settings.trust_proxy:
            scheme = headers.get("x-forwarded-proto", scheme)
            host = headers.get("x-forwarded-host", host)
        allowed = [origin(f"{scheme}://{host}")]
    if actual is None or actual not in allowed:
        raise OrderError(403, "This request came from an unapproved origin.")


class DemoRoute(APIRoute):
    """Check the matched route before reading the body or opening an order transaction."""

    def get_route_handler(self):
        handle = super().get_route_handler()

        async def guarded(request: Request):
            settings = get_settings()
            method = request.method
            if self.path.startswith("/api/orders"):
                role = session_role(request, settings)
                if role is None:
                    raise OrderError(401, "Choose a demo role to continue.")
                if self.path.endswith("/report.pdf") or (
                    self.path == "/api/orders" and method == "POST"
                ):
                    required = "reception"
                elif method != "GET":
                    required = "technician"
                else:
                    required = None
                if required is not None and role != required:
                    raise OrderError(403, "Your role cannot perform this action.")
            if method in ("POST", "PATCH", "PUT"):
                check_origin(request, settings)
            action = rate_action(self.path, method)
            if settings.rate_limit_enabled and action:
                address = client_address(request, settings.trust_proxy)
                await run_in_threadpool(check_rate, settings.database_url, action, address)
            return await handle(request)

        return guarded


router = APIRouter(prefix="/api/auth", tags=["auth"], route_class=DemoRoute)


class Login(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Role


class Session(BaseModel):
    role: Role | None


@router.post("/login")
def login(body: Login, response: Response, settings: Config) -> Session:
    response.set_cookie(
        COOKIE,
        issue(body.role, settings),
        max_age=LIFETIME,
        path="/",
        secure=settings.cookie_secure,
        httponly=True,
        samesite="lax",
    )
    response.headers["Cache-Control"] = "no-store"
    return Session(role=body.role)


@router.post("/logout")
def logout(response: Response, settings: Config) -> Session:
    response.delete_cookie(
        COOKIE, path="/", secure=settings.cookie_secure, httponly=True, samesite="lax"
    )
    response.headers["Cache-Control"] = "no-store"
    return Session(role=None)


@router.get("/me")
def me(request: Request, response: Response, settings: Config) -> Session:
    response.headers["Cache-Control"] = "no-store"
    return Session(role=session_role(request, settings))
