from fastapi import FastAPI

from .routers import health, modules, finance

app = FastAPI(
    title="RestO API",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
    swagger_ui_oauth2_redirect_url="/api/docs/oauth2-redirect",
)
app.include_router(health.router, prefix="/api")
app.include_router(modules.router, prefix="/api")
app.include_router(finance.router, prefix="/api")

