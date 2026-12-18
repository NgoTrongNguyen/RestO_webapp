from collections.abc import Callable
from typing import Any, TypeVar

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from psycopg import errors

from ..auth.security import protect_browser_request
from ..auth.store import current_account
from ..database import connect
from ..inventory import service
from ..inventory.schemas import (
    Ingredient,
    IngredientCreate,
    IngredientUpdate,
    Supplier,
    SupplierCreate,
    SupplierUpdate,
    UnitConversion,
    UnitConversionCreate,
    UnitConversionUpdate,
)

# Vai trò dùng được phân hệ kho ngoài quyền "inventory:write" của UC7 (quản lý kho).
INVENTORY_SUPERVISOR_ROLES = frozenset({"admin", "manager"})


def inventory_account(request: Request, response: Response) -> dict:
    """Tài khoản đang đăng nhập, có quyền dùng phân hệ kho (UC7 kiểm tra phiên)."""
    account = current_account(request)
    if "inventory:write" not in account["permissions"] and not INVENTORY_SUPERVISOR_ROLES & set(account["roles"]):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Bạn không có quyền thực hiện thao tác này.")
    response.headers["Cache-Control"] = "no-store"
    return account


router = APIRouter(
    prefix="/inventory",
    tags=["inventory"],
    dependencies=[Depends(protect_browser_request), Depends(inventory_account)],
)

T = TypeVar("T")


def run(operation: Callable[..., T], *args: Any) -> T:
    """Chạy một nghiệp vụ trong một transaction và đổi lỗi thành HTTP."""
    try:
        with connect() as connection:
            return operation(service.prepare(connection), *args)
    except service.InventoryError as error:
        raise HTTPException(status_code=error.status_code, detail=error.message) from error
    except errors.UniqueViolation as error:
        raise HTTPException(status.HTTP_409_CONFLICT, service.unique_violation_message(error)) from error
    except (errors.CheckViolation, errors.NumericValueOutOfRange) as error:
        raise HTTPException(422,"Giá trị không hợp lệ.") from error
    except psycopg.OperationalError as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Không kết nối được cơ sở dữ liệu.") from error


# Nhà cung cấp


@router.get("/suppliers")
def list_suppliers(include_inactive: bool = False) -> list[Supplier]:
    return run(service.list_suppliers, include_inactive)


@router.post("/suppliers", status_code=status.HTTP_201_CREATED)
def create_supplier(payload: SupplierCreate) -> Supplier:
    return run(service.create_supplier, payload)


@router.get("/suppliers/{supplier_id}")
def get_supplier(supplier_id: int) -> Supplier:
    return run(service.get_supplier, supplier_id)


@router.patch("/suppliers/{supplier_id}")
def update_supplier(supplier_id: int, payload: SupplierUpdate) -> Supplier:
    return run(service.update_supplier, supplier_id, payload)


# Nguyên liệu


@router.get("/ingredients")
def list_ingredients(include_inactive: bool = False) -> list[Ingredient]:
    return run(service.list_ingredients, include_inactive)


@router.post("/ingredients", status_code=status.HTTP_201_CREATED)
def create_ingredient(payload: IngredientCreate) -> Ingredient:
    return run(service.create_ingredient, payload)


@router.get("/ingredients/{ingredient_id}")
def get_ingredient(ingredient_id: int) -> Ingredient:
    return run(service.get_ingredient, ingredient_id)


@router.patch("/ingredients/{ingredient_id}")
def update_ingredient(ingredient_id: int, payload: IngredientUpdate) -> Ingredient:
    return run(service.update_ingredient, ingredient_id, payload)


# Hệ số quy đổi đơn vị


@router.get("/unit-conversions")
def list_unit_conversions(ingredient_id: int | None = Query(default=None)) -> list[UnitConversion]:
    return run(service.list_unit_conversions, ingredient_id)


@router.post("/unit-conversions", status_code=status.HTTP_201_CREATED)
def create_unit_conversion(payload: UnitConversionCreate) -> UnitConversion:
    return run(service.create_unit_conversion, payload)


@router.get("/unit-conversions/{conversion_id}")
def get_unit_conversion(conversion_id: int) -> UnitConversion:
    return run(service.get_unit_conversion, conversion_id)


@router.patch("/unit-conversions/{conversion_id}")
def update_unit_conversion(conversion_id: int, payload: UnitConversionUpdate) -> UnitConversion:
    return run(service.update_unit_conversion, conversion_id, payload)


@router.delete("/unit-conversions/{conversion_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_unit_conversion(conversion_id: int) -> Response:
    run(service.delete_unit_conversion, conversion_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
