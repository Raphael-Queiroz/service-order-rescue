import logging
from contextlib import asynccontextmanager
from typing import Annotated, Literal

import psycopg
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from app.auth import router as auth_router
from app.config import Settings, get_settings
from app.db import ping
from app.errors import OrderError, order_error_response, validation_response
from app.limits import check_rate, client_address
from app.manage import seed
from app.order_files import router

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    if settings.seed_on_empty:
        await run_in_threadpool(seed, settings.database_url, only_if_empty=True)
    yield


app = FastAPI(title="Ipe Repair Workshop API", lifespan=lifespan)


class HealthResponse(BaseModel):
    status: Literal["ok", "error"]
    database: Literal["ok", "unavailable"]


@app.get("/api/health", responses={503: {"model": HealthResponse}})
@app.get("/health", responses={503: {"model": HealthResponse}})
def health(
    request: Request, settings: Annotated[Settings, Depends(get_settings)]
) -> HealthResponse:
    try:
        # The web proxy exposes /api/health. Only the private container probe uses /health.
        if request.url.path == "/api/health" and settings.rate_limit_enabled:
            address = client_address(request, settings.trust_proxy)
            check_rate(settings.database_url, "read", address)
        ping(settings.database_url)
    except psycopg.Error:
        logger.exception("Database health check failed")
        body = HealthResponse(status="error", database="unavailable")
        return JSONResponse(status_code=503, content=body.model_dump())
    return HealthResponse(status="ok", database="ok")


@app.exception_handler(psycopg.Error)
async def database_error(_request: Request, error: psycopg.Error) -> JSONResponse:
    logger.error("A service order query failed", exc_info=error)
    return JSONResponse(
        status_code=503,
        content={"message": "The database is unavailable. Try again."},
    )


app.add_exception_handler(OrderError, order_error_response)
app.add_exception_handler(RequestValidationError, validation_response)
app.include_router(auth_router)
app.include_router(router)
