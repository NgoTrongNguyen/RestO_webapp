"""Danh mục UC4: nhà cung cấp, nguyên liệu và hệ số quy đổi đơn vị.

Chỉ đọc và ghi các bảng inventory_*. Mỗi hàm nhận một kết nối psycopg; router mở kết nối
và transaction kết thúc khi khối `with connect()` đóng.

Quy tắc theo mức độ đã dùng:
- Chưa có phiếu nhập nào dùng tới: coi là đang nhập liệu, được xóa hẳn và không ghi nhật ký.
- Đã có phiếu nhập dùng tới: không xóa được (chỉ ngừng dùng), mọi lần sửa đều ghi nhật ký.
"""

import psycopg

from .common import (
    blank_to_none,
    conflict,
    invalid,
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

# Đã dùng: có phiếu nhập của NCC này, hoặc NCC từng được ghi trên một phiếu rồi bị đổi sang NCC khác.
SUPPLIER_SELECT = """
    SELECT s.*, (
        EXISTS (SELECT 1 FROM inventory_receipts r WHERE r.supplier_id = s.id)
        OR EXISTS (
            SELECT 1 FROM inventory_change_logs l
            WHERE l.entity_type = 'receipt'
              AND (l.changes -> 'before' ->> 'supplier_id' = s.id::text
                   OR l.changes -> 'after' ->> 'supplier_id' = s.id::text)
        )
    ) AS in_use
    FROM inventory_suppliers s
"""


def list_suppliers(connection: psycopg.Connection, include_inactive: bool) -> list[dict]:
    return connection.execute(
        SUPPLIER_SELECT + " WHERE %(all)s OR s.is_active ORDER BY s.code",
        {"all": include_inactive},
    ).fetchall()


def get_supplier(connection: psycopg.Connection, supplier_id: int, *, lock: bool = False) -> dict:
    statement = SUPPLIER_SELECT + " WHERE s.id = %s"
    if lock:
        statement += " FOR UPDATE OF s"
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
        RETURNING id
        """,
        (code, payload.name, blank_to_none(payload.phone), blank_to_none(payload.address)),
    ).fetchone()
    return get_supplier(connection, row["id"])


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
    if after["in_use"]:
        log_update(connection, "supplier", before, after, staff_id)
    return after


def delete_supplier(connection: psycopg.Connection, supplier_id: int, staff_id: int | None) -> None:
    supplier = get_supplier(connection, supplier_id, lock=True)
    if supplier["in_use"]:
        raise conflict(
            f"Nhà cung cấp {supplier['name']} đã có trong phiếu nhập, không xóa được. Hãy chuyển sang Ngừng dùng."
        )
    connection.execute(
        "DELETE FROM inventory_change_logs WHERE entity_type = 'supplier' AND entity_id = %s", (supplier_id,)
    )
    connection.execute("DELETE FROM inventory_suppliers WHERE id = %s", (supplier_id,))


# Nguyên liệu

# Đã dùng: có dòng phiếu, lô hoặc dòng lịch sử kho (kể cả dòng phiếu đã đổi sang nguyên liệu khác).
INGREDIENT_SELECT = """
    SELECT i.*, (
        EXISTS (SELECT 1 FROM inventory_receipt_details d WHERE d.ingredient_id = i.id)
        OR EXISTS (SELECT 1 FROM inventory_batches b WHERE b.ingredient_id = i.id)
        OR EXISTS (SELECT 1 FROM inventory_stock_movements m WHERE m.ingredient_id = i.id)
    ) AS in_use
    FROM inventory_ingredients i
"""


def list_ingredients(connection: psycopg.Connection, include_inactive: bool) -> list[dict]:
    return connection.execute(
        INGREDIENT_SELECT + " WHERE %(all)s OR i.is_active ORDER BY i.code",
        {"all": include_inactive},
    ).fetchall()


def get_ingredient(connection: psycopg.Connection, ingredient_id: int, *, lock: bool = False) -> dict:
    statement = INGREDIENT_SELECT + " WHERE i.id = %s"
    if lock:
        statement += " FOR UPDATE OF i"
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
        RETURNING id
        """,
        (code, payload.name, payload.base_unit, payload.min_stock_level),
    ).fetchone()
    return get_ingredient(connection, row["id"])


def update_ingredient(
    connection: psycopg.Connection, ingredient_id: int, payload: IngredientUpdate, staff_id: int | None
) -> dict:
    before = get_ingredient(connection, ingredient_id, lock=True)
    changes = payload.model_dump(exclude_unset=True)
    require_fields(changes, "name", "base_unit", "min_stock_level", "is_active")

    new_unit = changes.get("base_unit")
    if new_unit is not None and new_unit.casefold() != before["base_unit"].casefold():
        if before["in_use"]:
            raise conflict("Không đổi được đơn vị chuẩn khi nguyên liệu đã có phiếu nhập.")
        has_conversions = connection.execute(
            "SELECT 1 FROM inventory_unit_conversions WHERE ingredient_id = %s LIMIT 1",
            (ingredient_id,),
        ).fetchone()
        if has_conversions:
            raise conflict("Nguyên liệu đã có hệ số quy đổi theo đơn vị cũ, không đổi được đơn vị chuẩn.")

    update_row(connection, "inventory_ingredients", ingredient_id, changes)
    after = get_ingredient(connection, ingredient_id)
    if after["in_use"]:
        log_update(connection, "ingredient", before, after, staff_id)
    return after


def delete_ingredient(connection: psycopg.Connection, ingredient_id: int, staff_id: int | None) -> None:
    ingredient = get_ingredient(connection, ingredient_id, lock=True)
    if ingredient["in_use"]:
        raise conflict(
            f"Nguyên liệu {ingredient['name']} đã có trong phiếu nhập, không xóa được. Hãy chuyển sang Ngừng dùng."
        )
    connection.execute(
        """
        DELETE FROM inventory_change_logs
        WHERE (entity_type = 'ingredient' AND entity_id = %(id)s)
           OR (entity_type = 'unit_conversion' AND entity_id IN (
                SELECT id FROM inventory_unit_conversions WHERE ingredient_id = %(id)s))
        """,
        {"id": ingredient_id},
    )
    connection.execute("DELETE FROM inventory_unit_conversions WHERE ingredient_id = %s", (ingredient_id,))
    connection.execute("DELETE FROM inventory_ingredients WHERE id = %s", (ingredient_id,))


# Hệ số quy đổi đơn vị

# Đã dùng: có dòng phiếu nhập của nguyên liệu này với đúng đơn vị đó.
CONVERSION_SELECT = """
    SELECT c.*, i.name AS ingredient_name, i.base_unit, EXISTS (
        SELECT 1 FROM inventory_receipt_details d
        WHERE d.ingredient_id = c.ingredient_id AND lower(btrim(d.input_unit)) = lower(btrim(c.unit))
    ) AS in_use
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


def get_unit_conversion(connection: psycopg.Connection, conversion_id: int, *, lock: bool = False) -> dict:
    statement = CONVERSION_SELECT + " WHERE c.id = %s"
    if lock:
        statement += " FOR UPDATE OF c"
    row = connection.execute(statement, (conversion_id,)).fetchone()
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
    return get_unit_conversion(connection, row["id"])


def update_unit_conversion(
    connection: psycopg.Connection,
    conversion_id: int,
    payload: UnitConversionUpdate,
    staff_id: int | None,
) -> dict:
    before = get_unit_conversion(connection, conversion_id, lock=True)
    changes = payload.model_dump(exclude_unset=True)
    require_fields(changes, "unit", "factor", "is_active")
    if "unit" in changes:
        ensure_not_base_unit(changes["unit"], before)
        if before["in_use"] and changes["unit"].casefold() != before["unit"].casefold():
            raise conflict(
                "Đơn vị này đã dùng trong phiếu nhập, không đổi tên được. "
                "Hãy ngừng dùng hệ số này và thêm hệ số mới."
            )
    update_row(connection, "inventory_unit_conversions", conversion_id, changes)
    after = get_unit_conversion(connection, conversion_id)
    if after["in_use"]:
        log_update(connection, "unit_conversion", before, after, staff_id)
    return after


def delete_unit_conversion(connection: psycopg.Connection, conversion_id: int, staff_id: int | None) -> None:
    conversion = get_unit_conversion(connection, conversion_id, lock=True)
    if conversion["in_use"]:
        raise conflict(
            f"Đơn vị {conversion['unit']} đã dùng trong phiếu nhập, không xóa được. Hãy chuyển sang Ngừng dùng."
        )
    connection.execute(
        "DELETE FROM inventory_change_logs WHERE entity_type = 'unit_conversion' AND entity_id = %s",
        (conversion_id,),
    )
    connection.execute("DELETE FROM inventory_unit_conversions WHERE id = %s", (conversion_id,))
