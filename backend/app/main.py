from typing import Literal

import psycopg
from fastapi import FastAPI, Response, status
from pydantic import BaseModel

from .database import connect

app = FastAPI(
    title="RestO API",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
    swagger_ui_oauth2_redirect_url="/api/docs/oauth2-redirect",
)


class HealthStatus(BaseModel):
    api: Literal["ok"] = "ok"
    database: Literal["ok", "unavailable"]


@app.get(
    "/api/health",
    responses={503: {"model": HealthStatus, "description": "PostgreSQL unavailable"}},
)
def health(response: Response) -> HealthStatus:
    try:
        with connect() as connection:
            connection.execute("SELECT 1")
    except psycopg.Error:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return HealthStatus(database="unavailable")

    return HealthStatus(database="ok")
