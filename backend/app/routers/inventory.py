from collections.abc import Callable
from typing import Annotated, Any, TypeVar

import psycopg
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status
from psycopg import errors

from ..auth.security import protect_browser_request
from ..auth.store import current_account
from ..database import connect
from ..inventory import common, receipts, service
from ..inventory.schemas import (
    ChangeLog,
    Ingredient,
    IngredientCreate,
    IngredientUpdate,
    Receipt,
    ReceiptCancel,
    ReceiptCreate,
    ReceiptLineUpdate,
    ReceiptSummary,
    ReceiptUpdate,
    StockBatch,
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

# Mã nhân viên thực hiện thao tác. Tạm thời giao diện gửi qua header; khi UC7 có đăng nhập
# thì lấy từ phiên đăng nhập thay cho header này.
StaffId = Annotated[int | None, Header(alias="X-Staff-Id", description="Mã nhân viên thực hiện thao tác")]


def run(operation: Callable[..., T], *args: Any) -> T:
    """Chạy một nghiệp vụ trong một transaction và đổi lỗi thành HTTP."""
    try:
        with connect() as connection:
            return operation(common.prepare(connection), *args)
    except common.InventoryError as error:
        raise HTTPException(status_code=error.status_code, detail=error.message) from error
    except errors.UniqueViolation as error:
        raise HTTPException(status.HTTP_409_CONFLICT, common.unique_violation_message(error)) from error
    except errors.ForeignKeyViolation as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Dữ liệu đang được dùng hoặc vừa bị thay đổi, hãy tải lại rồi thử lại."
        ) from error
    except (errors.CheckViolation, errors.NumericValueOutOfRange) as error:
        raise HTTPException(422, "Giá trị không hợp lệ.") from error
    except psycopg.OperationalError as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Không kết nối được cơ sở dữ liệu.") from error


# Nhà cung cấp


@router.get("/suppliers")
def list_suppliers(include_inactive: bool = False) -> list[Supplier]:
    return run(service.list_suppliers, include_inactive)


@router.post("/suppliers", status_code=status.HTTP_201_CREATED)
def create_supplier(payload: SupplierCreate, staff_id: StaffId = None) -> Supplier:
    return run(service.create_supplier, payload, staff_id)


@router.get("/suppliers/{supplier_id}")
def get_supplier(supplier_id: int) -> Supplier:
    return run(service.get_supplier, supplier_id)


@router.patch("/suppliers/{supplier_id}")
def update_supplier(supplier_id: int, payload: SupplierUpdate, staff_id: StaffId = None) -> Supplier:
    return run(service.update_supplier, supplier_id, payload, staff_id)


@router.delete("/suppliers/{supplier_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_supplier(supplier_id: int, staff_id: StaffId = None) -> Response:
    """Chỉ xóa được NCC chưa có trong phiếu nhập nào (coi là nhập nhầm). Đã dùng thì trả 409."""
    run(service.delete_supplier, supplier_id, staff_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# Nguyên liệu


@router.get("/ingredients")
def list_ingredients(include_inactive: bool = False) -> list[Ingredient]:
    return run(service.list_ingredients, include_inactive)


@router.post("/ingredients", status_code=status.HTTP_201_CREATED)
def create_ingredient(payload: IngredientCreate, staff_id: StaffId = None) -> Ingredient:
    return run(service.create_ingredient, payload, staff_id)


@router.get("/ingredients/{ingredient_id}")
def get_ingredient(ingredient_id: int) -> Ingredient:
    return run(service.get_ingredient, ingredient_id)


@router.patch("/ingredients/{ingredient_id}")
def update_ingredient(ingredient_id: int, payload: IngredientUpdate, staff_id: StaffId = None) -> Ingredient:
    return run(service.update_ingredient, ingredient_id, payload, staff_id)


@router.delete("/ingredients/{ingredient_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_ingredient(ingredient_id: int, staff_id: StaffId = None) -> Response:
    """Chỉ xóa được nguyên liệu chưa có trong phiếu nhập nào (kèm các hệ số quy đổi của nó)."""
    run(service.delete_ingredient, ingredient_id, staff_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# Hệ số quy đổi đơn vị. Chưa dùng trong phiếu thì xóa được; đã dùng thì chỉ ngừng dùng.


@router.get("/unit-conversions")
def list_unit_conversions(
    ingredient_id: int | None = Query(default=None), include_inactive: bool = False
) -> list[UnitConversion]:
    return run(service.list_unit_conversions, ingredient_id, include_inactive)


@router.post("/unit-conversions", status_code=status.HTTP_201_CREATED)
def create_unit_conversion(payload: UnitConversionCreate, staff_id: StaffId = None) -> UnitConversion:
    return run(service.create_unit_conversion, payload, staff_id)


@router.get("/unit-conversions/{conversion_id}")
def get_unit_conversion(conversion_id: int) -> UnitConversion:
    return run(service.get_unit_conversion, conversion_id)


@router.patch("/unit-conversions/{conversion_id}")
def update_unit_conversion(
    conversion_id: int, payload: UnitConversionUpdate, staff_id: StaffId = None
) -> UnitConversion:
    return run(service.update_unit_conversion, conversion_id, payload, staff_id)


@router.delete("/unit-conversions/{conversion_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_unit_conversion(conversion_id: int, staff_id: StaffId = None) -> Response:
    run(service.delete_unit_conversion, conversion_id, staff_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# Phiếu nhập. Không xóa; phiếu nhập sai thì sửa (kèm lý do) hoặc hủy (kèm lý do).


@router.get("/receipts")
def list_receipts(include_cancelled: bool = False) -> list[ReceiptSummary]:
    return run(receipts.list_receipts, include_cancelled)


@router.post("/receipts", status_code=status.HTTP_201_CREATED)
def create_receipt(payload: ReceiptCreate, staff_id: StaffId = None) -> Receipt:
    return run(receipts.create_receipt, payload, staff_id)


@router.get("/receipts/{receipt_id}")
def get_receipt(receipt_id: int) -> Receipt:
    return run(receipts.get_receipt, receipt_id)


@router.patch("/receipts/{receipt_id}")
def update_receipt(receipt_id: int, payload: ReceiptUpdate, staff_id: StaffId = None) -> Receipt:
    return run(receipts.update_receipt, receipt_id, payload, staff_id)


@router.patch("/receipts/{receipt_id}/lines/{line_id}")
def update_receipt_line(
    receipt_id: int, line_id: int, payload: ReceiptLineUpdate, staff_id: StaffId = None
) -> Receipt:
    return run(receipts.update_receipt_line, receipt_id, line_id, payload, staff_id)


@router.post("/receipts/{receipt_id}/cancel")
def cancel_receipt(receipt_id: int, payload: ReceiptCancel, staff_id: StaffId = None) -> Receipt:
    return run(receipts.cancel_receipt, receipt_id, payload, staff_id)


@router.get("/receipts/{receipt_id}/history")
def receipt_history(receipt_id: int) -> list[ChangeLog]:
    return run(receipts.receipt_history, receipt_id)


# Tồn kho và nhật ký


@router.get("/batches")
def list_stock_batches() -> list[StockBatch]:
    """Các lô còn hàng trong kho (kể cả lô hết hạn chưa xử lý), theo thứ tự FIFO."""
    return run(receipts.list_stock_batches)


@router.get("/change-logs")
def list_change_logs(
    entity_type: str | None = None,
    entity_id: int | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[ChangeLog]:
    return run(receipts.list_change_logs, entity_type, entity_id, limit)
