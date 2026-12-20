from fastapi import FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .routers import accounts, auth, billing, finance, health, inventory, menu, modules, orders, staff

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
app.include_router(auth.router, prefix="/api")
app.include_router(accounts.router, prefix="/api")
app.include_router(orders.router, prefix="/api")
app.include_router(billing.router, prefix="/api")
app.include_router(inventory.router, prefix="/api")
app.include_router(menu.router, prefix="/api")
app.include_router(staff.router, prefix="/api")

PRIVATE_PATHS = (
    "/api/auth/", "/api/accounts", "/api/finance/report",
    "/api/orders", "/api/billing", "/api/inventory", "/api/menu", "/api/staff",
)


@app.middleware("http")
async def prevent_private_response_caching(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith(PRIVATE_PATHS):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, error: RequestValidationError):
    if request.url.path.startswith(("/api/auth/", "/api/accounts", "/api/orders", "/api/billing", "/api/menu", "/api/staff")):
        return JSONResponse({"detail": "Kiểm tra thông tin đã nhập."}, status_code=422)
    return await request_validation_exception_handler(request, error)
