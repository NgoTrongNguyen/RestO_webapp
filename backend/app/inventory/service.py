"""Danh mục UC4: nhà cung cấp, nguyên liệu và hệ số quy đổi đơn vị.

Chỉ đọc và ghi các bảng inventory_*. Mỗi hàm nhận một kết nối psycopg; router mở kết nối
và transaction kết thúc khi khối `with connect()` đóng. Mọi thao tác ghi đều được ghi nhật ký.
Không có thao tác xóa: thay vào đó chuyển sang ngừng dùng.
"""

import psycopg

from .common import (
    blank_to_none,
    conflict,
    invalid,
    log_create,
    log_update,
    not_found,
    require_fields,
    resolve_code,
    update_row,
)
from .schemas import (
    IngredientCreate,
    IngredientUpdate,
    SupplierCreate,
    SupplierUpdate,
    UnitConversionCreate,
    UnitConversionUpdate,
)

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


def get_supplier(connection: psycopg.Connection, supplier_id: int, *, lock: bool = False) -> dict:
    statement = "SELECT * FROM inventory_suppliers WHERE id = %s"
    if lock:
        statement += " FOR UPDATE"
    row = connection.execute(statement, (supplier_id,)).fetchone()
    if row is None:
        raise not_found("Không tìm thấy nhà cung cấp.")
    return row


def create_supplier(
    connection: psycopg.Connection, payload: SupplierCreate, staff_id: int | None
) -> dict:
    code = resolve_code(connection, "inventory_suppliers", payload.code)
    row = connection.execute(
        """
        INSERT INTO inventory_suppliers (code, name, phone, address)
        VALUES (%s, %s, %s, %s)
        RETURNING *
        """,
        (code, payload.name, blank_to_none(payload.phone), blank_to_none(payload.address)),
    ).fetchone()
    log_create(connection, "supplier", row, staff_id)
    return row


def update_supplier(
    connection: psycopg.Connection, supplier_id: int, payload: SupplierUpdate, staff_id: int | None
) -> dict:
    before = get_supplier(connection, supplier_id, lock=True)
    changes = payload.model_dump(exclude_unset=True)
    require_fields(changes, "name", "is_active")
    for column in ("phone", "address"):
        if column in changes:
            changes[column] = blank_to_none(changes[column])
    update_row(connection, "inventory_suppliers", supplier_id, changes)
    after = get_supplier(connection, supplier_id)
    log_update(connection, "supplier", before, after, staff_id)
    return after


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


def create_ingredient(
    connection: psycopg.Connection, payload: IngredientCreate, staff_id: int | None
) -> dict:
    code = resolve_code(connection, "inventory_ingredients", payload.code)
    row = connection.execute(
        """
        INSERT INTO inventory_ingredients (code, name, base_unit, min_stock_level)
        VALUES (%s, %s, %s, %s)
        RETURNING *
        """,
        (code, payload.name, payload.base_unit, payload.min_stock_level),
    ).fetchone()
    log_create(connection, "ingredient", row, staff_id)
    return row


def update_ingredient(
    connection: psycopg.Connection, ingredient_id: int, payload: IngredientUpdate, staff_id: int | None
) -> dict:
    before = get_ingredient(connection, ingredient_id, lock=True)
    changes = payload.model_dump(exclude_unset=True)
    require_fields(changes, "name", "base_unit", "min_stock_level", "is_active")

    new_unit = changes.get("base_unit")
    if new_unit is not None and new_unit.casefold() != before["base_unit"].casefold():
        has_receipts = connection.execute(
            "SELECT 1 FROM inventory_receipt_details WHERE ingredient_id = %s LIMIT 1",
            (ingredient_id,),
        ).fetchone()
        if has_receipts or before["current_stock"] != 0:
            raise conflict("Không đổi được đơn vị chuẩn khi nguyên liệu đã có phiếu nhập.")
        has_conversions = connection.execute(
            "SELECT 1 FROM inventory_unit_conversions WHERE ingredient_id = %s LIMIT 1",
            (ingredient_id,),
        ).fetchone()
        if has_conversions:
            raise conflict("Nguyên liệu đã có hệ số quy đổi theo đơn vị cũ, không đổi được đơn vị chuẩn.")

    update_row(connection, "inventory_ingredients", ingredient_id, changes)
    after = get_ingredient(connection, ingredient_id)
    log_update(connection, "ingredient", before, after, staff_id)
    return after


# Hệ số quy đổi đơn vị

CONVERSION_SELECT = """
    SELECT c.*, i.name AS ingredient_name, i.base_unit
    FROM inventory_unit_conversions c
    JOIN inventory_ingredients i ON i.id = c.ingredient_id
"""


def list_unit_conversions(
    connection: psycopg.Connection, ingredient_id: int | None, include_inactive: bool
) -> list[dict]:
    return connection.execute(
        CONVERSION_SELECT
        + """
        WHERE (%(ingredient)s::bigint IS NULL OR c.ingredient_id = %(ingredient)s)
          AND (%(all)s OR c.is_active)
        ORDER BY c.code
        """,
        {"ingredient": ingredient_id, "all": include_inactive},
    ).fetchall()


def get_unit_conversion(connection: psycopg.Connection, conversion_id: int) -> dict:
    row = connection.execute(CONVERSION_SELECT + " WHERE c.id = %s", (conversion_id,)).fetchone()
    if row is None:
        raise not_found("Không tìm thấy hệ số quy đổi.")
    return row


def ensure_not_base_unit(unit: str, ingredient: dict) -> None:
    if unit.casefold() == ingredient["base_unit"].casefold():
        raise invalid("Đơn vị quy đổi phải khác đơn vị chuẩn của nguyên liệu.")


def create_unit_conversion(
    connection: psycopg.Connection, payload: UnitConversionCreate, staff_id: int | None
) -> dict:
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
    created = get_unit_conversion(connection, row["id"])
    log_create(connection, "unit_conversion", created, staff_id)
    return created


def update_unit_conversion(
    connection: psycopg.Connection,
    conversion_id: int,
    payload: UnitConversionUpdate,
    staff_id: int | None,
) -> dict:
    connection.execute("SELECT 1 FROM inventory_unit_conversions WHERE id = %s FOR UPDATE", (conversion_id,))
    before = get_unit_conversion(connection, conversion_id)
    changes = payload.model_dump(exclude_unset=True)
    require_fields(changes, "unit", "factor", "is_active")
    if "unit" in changes:
        ensure_not_base_unit(changes["unit"], before)
    update_row(connection, "inventory_unit_conversions", conversion_id, changes)
    after = get_unit_conversion(connection, conversion_id)
    log_update(connection, "unit_conversion", before, after, staff_id)
    return after
