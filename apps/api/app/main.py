import logging
from typing import Annotated, Literal

import psycopg
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.config import Settings, get_settings
from app.db import ping
from app.errors import OrderError, order_error_response, validation_response
from app.order_files import router

logger = logging.getLogger(__name__)
app = FastAPI(title="Ipe Repair Workshop API")


class HealthResponse(BaseModel):
    status: Literal["ok", "error"]
    database: Literal["ok", "unavailable"]


@app.get("/health", responses={503: {"model": HealthResponse}})
def health(settings: Annotated[Settings, Depends(get_settings)]) -> HealthResponse:
    try:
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
app.include_router(router)
