from typing import Literal

import psycopg
from fastapi import APIRouter, Response, status
from pydantic import BaseModel

from ..database import connect

router = APIRouter(tags=["system"])


class HealthStatus(BaseModel):
    api: Literal["ok"] = "ok"
    database: Literal["ok", "unavailable"]


@router.get(
    "/health",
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
