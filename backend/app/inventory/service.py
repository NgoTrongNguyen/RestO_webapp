"""Nghiệp vụ UC4: nhà cung cấp, nguyên liệu và hệ số quy đổi đơn vị.

Chỉ đọc và ghi các bảng inventory_*. Mỗi hàm nhận một kết nối psycopg; router mở kết nối
và transaction kết thúc khi khối `with connect()` đóng.
"""

from typing import Any

import psycopg
from psycopg import errors, sql
from psycopg.rows import dict_row

from .schemas import (
    IngredientCreate,
    IngredientUpdate,
    SupplierCreate,
    SupplierUpdate,
    UnitConversionCreate,
    UnitConversionUpdate,
)


class InventoryError(Exception):
    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def not_found(message: str) -> InventoryError:
    return InventoryError(404, message)


def conflict(message: str) -> InventoryError:
    return InventoryError(409, message)


def invalid(message: str) -> InventoryError:
    return InventoryError(422, message)


# Bảng → (tiền tố mã, sequence sinh mã). Giá trị cố định, không lấy từ người dùng.
CODE_SOURCES = {
    "inventory_suppliers": ("NCC", "inventory_suppliers_code_seq"),
    "inventory_ingredients": ("NL", "inventory_ingredients_code_seq"),
    "inventory_unit_conversions": ("QD", "inventory_unit_conversions_code_seq"),
}

UNIQUE_MESSAGES = {
    "inventory_suppliers_code_key": "Mã nhà cung cấp đã tồn tại.",
    "inventory_ingredients_code_key": "Mã nguyên liệu đã tồn tại.",
    "inventory_ingredients_name_unique": "Tên nguyên liệu đã tồn tại.",
    "inventory_unit_conversions_code_key": "Mã quy đổi đã tồn tại.",
    "inventory_unit_conversions_ingredient_unit_unique": "Nguyên liệu này đã có hệ số cho đơn vị đó.",
}


def prepare(connection: psycopg.Connection) -> psycopg.Connection:
    connection.row_factory = dict_row
    return connection


def unique_violation_message(error: errors.UniqueViolation) -> str:
    return UNIQUE_MESSAGES.get(error.diag.constraint_name or "", "Dữ liệu bị trùng.")


def resolve_code(connection: psycopg.Connection, table: str, code: str | None) -> str:
    if code:
        return code.upper()
    prefix, sequence = CODE_SOURCES[table]
    exists = sql.SQL("SELECT 1 FROM {} WHERE code = %s").format(sql.Identifier(table))
    while True:
        number = connection.execute("SELECT nextval(%s::regclass) AS n", (sequence,)).fetchone()["n"]
        candidate = f"{prefix}{number:02d}"
        if connection.execute(exists, (candidate,)).fetchone() is None:
            return candidate


def blank_to_none(value: str | None) -> str | None:
    return value or None


def update_row(
    connection: psycopg.Connection,
    table: str,
    row_id: int,
    changes: dict[str, Any],
) -> None:
    if not changes:
        return
    assignments = sql.SQL(", ").join(
        sql.SQL("{} = %s").format(sql.Identifier(column)) for column in changes
    )
    statement = sql.SQL("UPDATE {} SET {}, updated_at = now() WHERE id = %s").format(
        sql.Identifier(table), assignments
    )
    connection.execute(statement, (*changes.values(), row_id))


FIELD_LABELS = {
    "name": "Tên",
    "base_unit": "Đơn vị chuẩn",
    "min_stock_level": "Mức tồn tối thiểu",
    "is_active": "Trạng thái",
    "unit": "Đơn vị",
    "factor": "Hệ số quy đổi",
}


def require_fields(changes: dict[str, Any], *columns: str) -> None:
    for column in columns:
        if column in changes and changes[column] is None:
            raise invalid(f"{FIELD_LABELS.get(column, column)} không được để trống.")


# Nhà cung cấp


def list_suppliers(connection: psycopg.Connection, include_inactive: bool) -> list[dict]:
    return connection.execute(
        """
        SELECT * FROM inventory_suppliers
        WHERE %(all)s OR is_active
        ORDER BY code
        """,
        {"all": include_inactive},
    ).fetchall()


def get_supplier(connection: psycopg.Connection, supplier_id: int) -> dict:
    row = connection.execute(
        "SELECT * FROM inventory_suppliers WHERE id = %s", (supplier_id,)
    ).fetchone()
    if row is None:
        raise not_found("Không tìm thấy nhà cung cấp.")
    return row


def create_supplier(connection: psycopg.Connection, payload: SupplierCreate) -> dict:
    code = resolve_code(connection, "inventory_suppliers", payload.code)
    return connection.execute(
        """
        INSERT INTO inventory_suppliers (code, name, phone, address)
        VALUES (%s, %s, %s, %s)
        RETURNING *
        """,
        (code, payload.name, blank_to_none(payload.phone), blank_to_none(payload.address)),
    ).fetchone()


def update_supplier(connection: psycopg.Connection, supplier_id: int, payload: SupplierUpdate) -> dict:
    get_supplier(connection, supplier_id)
    changes = payload.model_dump(exclude_unset=True)
    require_fields(changes, "name", "is_active")
    for column in ("phone", "address"):
        if column in changes:
            changes[column] = blank_to_none(changes[column])
    update_row(connection, "inventory_suppliers", supplier_id, changes)
    return get_supplier(connection, supplier_id)


# Nguyên liệu


def list_ingredients(connection: psycopg.Connection, include_inactive: bool) -> list[dict]:
    return connection.execute(
        """
        SELECT * FROM inventory_ingredients
        WHERE %(all)s OR is_active
        ORDER BY code
        """,
        {"all": include_inactive},
    ).fetchall()


def get_ingredient(connection: psycopg.Connection, ingredient_id: int, *, lock: bool = False) -> dict:
    statement = "SELECT * FROM inventory_ingredients WHERE id = %s"
    if lock:
        statement += " FOR UPDATE"
    row = connection.execute(statement, (ingredient_id,)).fetchone()
    if row is None:
        raise not_found("Không tìm thấy nguyên liệu.")
    return row


def create_ingredient(connection: psycopg.Connection, payload: IngredientCreate) -> dict:
    code = resolve_code(connection, "inventory_ingredients", payload.code)
    return connection.execute(
        """
        INSERT INTO inventory_ingredients (code, name, base_unit, min_stock_level)
        VALUES (%s, %s, %s, %s)
        RETURNING *
        """,
        (code, payload.name, payload.base_unit, payload.min_stock_level),
    ).fetchone()


def update_ingredient(
    connection: psycopg.Connection, ingredient_id: int, payload: IngredientUpdate
) -> dict:
    current = get_ingredient(connection, ingredient_id, lock=True)
    changes = payload.model_dump(exclude_unset=True)
    require_fields(changes, "name", "base_unit", "min_stock_level", "is_active")

    new_unit = changes.get("base_unit")
    if new_unit is not None and new_unit.casefold() != current["base_unit"].casefold():
        if current["current_stock"] != 0:
            raise conflict("Không đổi được đơn vị chuẩn khi nguyên liệu còn tồn kho.")
        has_conversions = connection.execute(
            "SELECT 1 FROM inventory_unit_conversions WHERE ingredient_id = %s LIMIT 1",
            (ingredient_id,),
        ).fetchone()
        if has_conversions:
            raise conflict("Xóa các hệ số quy đổi của nguyên liệu trước khi đổi đơn vị chuẩn.")

    update_row(connection, "inventory_ingredients", ingredient_id, changes)
    return get_ingredient(connection, ingredient_id)


# Hệ số quy đổi đơn vị

CONVERSION_SELECT = """
    SELECT c.*, i.name AS ingredient_name, i.base_unit
    FROM inventory_unit_conversions c
    JOIN inventory_ingredients i ON i.id = c.ingredient_id
"""


def list_unit_conversions(connection: psycopg.Connection, ingredient_id: int | None) -> list[dict]:
    return connection.execute(
        CONVERSION_SELECT
        + " WHERE %(ingredient)s::bigint IS NULL OR c.ingredient_id = %(ingredient)s ORDER BY c.code",
        {"ingredient": ingredient_id},
    ).fetchall()


def get_unit_conversion(connection: psycopg.Connection, conversion_id: int) -> dict:
    row = connection.execute(CONVERSION_SELECT + " WHERE c.id = %s", (conversion_id,)).fetchone()
    if row is None:
        raise not_found("Không tìm thấy hệ số quy đổi.")
    return row


def ensure_not_base_unit(unit: str, ingredient: dict) -> None:
    if unit.casefold() == ingredient["base_unit"].casefold():
        raise invalid("Đơn vị quy đổi phải khác đơn vị chuẩn của nguyên liệu.")


def create_unit_conversion(connection: psycopg.Connection, payload: UnitConversionCreate) -> dict:
    ingredient = get_ingredient(connection, payload.ingredient_id, lock=True)
    ensure_not_base_unit(payload.unit, ingredient)
    code = resolve_code(connection, "inventory_unit_conversions", payload.code)
    row = connection.execute(
        """
        INSERT INTO inventory_unit_conversions (code, ingredient_id, unit, factor)
        VALUES (%s, %s, %s, %s)
        RETURNING id
        """,
        (code, payload.ingredient_id, payload.unit, payload.factor),
    ).fetchone()
    return get_unit_conversion(connection, row["id"])


def update_unit_conversion(
    connection: psycopg.Connection, conversion_id: int, payload: UnitConversionUpdate
) -> dict:
    current = get_unit_conversion(connection, conversion_id)
    changes = payload.model_dump(exclude_unset=True)
    require_fields(changes, "unit", "factor")
    if "unit" in changes:
        ensure_not_base_unit(changes["unit"], current)
    update_row(connection, "inventory_unit_conversions", conversion_id, changes)
    return get_unit_conversion(connection, conversion_id)


def delete_unit_conversion(connection: psycopg.Connection, conversion_id: int) -> None:
    deleted = connection.execute(
        "DELETE FROM inventory_unit_conversions WHERE id = %s RETURNING id", (conversion_id,)
    ).fetchone()
    if deleted is None:
        raise not_found("Không tìm thấy hệ số quy đổi.")
