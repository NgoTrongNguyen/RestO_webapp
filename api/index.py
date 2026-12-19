import logging
from threading import Lock

import psycopg
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from backend.app.main import app
from backend.app.migrate import migrate

logger = logging.getLogger(__name__)
_schema_lock = Lock()
_schema_ready = False


def ensure_schema() -> None:
    global _schema_ready
    with _schema_lock:
        if not _schema_ready:
            migrate()
            _schema_ready = True


@app.middleware("http")
async def initialize_database(request: Request, call_next):
    try:
        await run_in_threadpool(ensure_schema)
    except (psycopg.Error, RuntimeError):
        logger.error("RestO database initialization failed")
        payload = {"api": "ok", "database": "unavailable"} if request.url.path == "/api/health" else {
            "detail": "Cơ sở dữ liệu chưa sẵn sàng."
        }
        return JSONResponse(payload, status_code=503, headers={"Cache-Control": "no-store"})
    return await call_next(request)
