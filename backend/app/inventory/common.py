"""Tiện ích dùng chung của UC4: lỗi nghiệp vụ, sinh mã, cập nhật dòng, nhật ký thao tác."""

import json
from datetime import date, datetime
from decimal import Decimal
from typing import Any

import psycopg
from psycopg import errors, sql
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

# Ngày "hôm nay" của nhà hàng; container chạy giờ UTC nên luôn chỉ rõ múi giờ.
RESTAURANT_TIMEZONE = "Asia/Ho_Chi_Minh"


class InventoryError(Exception):
    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message

    def with_prefix(self, prefix: str) -> "InventoryError":
        return InventoryError(self.status_code, prefix + self.message)


def not_found(message: str) -> InventoryError:
    return InventoryError(404, message)


def conflict(message: str) -> InventoryError:
    return InventoryError(409, message)


def invalid(message: str) -> InventoryError:
    return InventoryError(422, message)


# Bảng → (tiền tố mã, sequence sinh mã, số chữ số tối thiểu). Giá trị cố định, không lấy từ người dùng.
CODE_SOURCES = {
    "inventory_suppliers": ("NCC", "inventory_suppliers_code_seq", 2),
    "inventory_ingredients": ("NL", "inventory_ingredients_code_seq", 2),
    "inventory_unit_conversions": ("QD", "inventory_unit_conversions_code_seq", 2),
    "inventory_receipts": ("PN", "inventory_receipts_code_seq", 3),
    "inventory_batches": ("LO", "inventory_batches_code_seq", 3),
    "inventory_stock_movements": ("LS", "inventory_stock_movements_code_seq", 3),
    "inventory_change_logs": ("NK", "inventory_change_logs_code_seq", 4),
}

UNIQUE_MESSAGES = {
    "inventory_suppliers_code_key": "Mã nhà cung cấp đã tồn tại.",
    "inventory_ingredients_code_key": "Mã nguyên liệu đã tồn tại.",
    "inventory_ingredients_name_unique": "Tên nguyên liệu đã tồn tại.",
    "inventory_unit_conversions_code_key": "Mã quy đổi đã tồn tại.",
    "inventory_unit_conversions_ingredient_unit_unique": (
        "Nguyên liệu này đã có hệ số cho đơn vị đó. Nếu đang ngừng dùng, hãy bấm Dùng lại."
    ),
}

FIELD_LABELS = {
    "name": "Tên",
    "base_unit": "Đơn vị chuẩn",
    "min_stock_level": "Mức tồn tối thiểu",
    "is_active": "Trạng thái",
    "unit": "Đơn vị",
    "factor": "Hệ số quy đổi",
    "ingredient_id": "Nguyên liệu",
    "quantity": "Số lượng",
    "amount": "Giá tiền",
    "manufacture_date": "NSX",
    "expiry_date": "HSD",
    "supplier_id": "Nhà cung cấp",
}


def prepare(connection: psycopg.Connection) -> psycopg.Connection:
    connection.row_factory = dict_row
    return connection


def unique_violation_message(error: errors.UniqueViolation) -> str:
    return UNIQUE_MESSAGES.get(error.diag.constraint_name or "", "Dữ liệu bị trùng.")


def resolve_code(connection: psycopg.Connection, table: str, code: str | None = None) -> str:
    if code:
        return code.upper()
    prefix, sequence, width = CODE_SOURCES[table]
    exists = sql.SQL("SELECT 1 FROM {} WHERE code = %s").format(sql.Identifier(table))
    while True:
        number = connection.execute("SELECT nextval(%s::regclass) AS n", (sequence,)).fetchone()["n"]
        candidate = f"{prefix}{number:0{width}d}"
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


def require_fields(changes: dict[str, Any], *columns: str) -> None:
    for column in columns:
        if column in changes and changes[column] is None:
            raise invalid(f"{FIELD_LABELS.get(column, column)} không được để trống.")


def restaurant_today(connection: psycopg.Connection) -> date:
    return connection.execute(
        "SELECT (now() AT TIME ZONE %s)::date AS today", (RESTAURANT_TIMEZONE,)
    ).fetchone()["today"]


# Nhật ký thao tác

SNAPSHOT_EXCLUDED = {"id", "created_at", "updated_at"}


def snapshot(row: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in row.items() if key not in SNAPSHOT_EXCLUDED}


def diff(before: dict[str, Any], after: dict[str, Any]) -> dict[str, dict[str, Any]]:
    changed = [key for key in after if before.get(key) != after[key]]
    return {
        "before": {key: before.get(key) for key in changed},
        "after": {key: after[key] for key in changed},
    }


def _json_default(value: Any) -> str:
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    raise TypeError(f"Không chuyển được {type(value).__name__} sang JSON")


def _dumps(value: Any) -> str:
    return json.dumps(value, default=_json_default, ensure_ascii=False)


def log_change(
    connection: psycopg.Connection,
    *,
    entity_type: str,
    entity: dict[str, Any],
    action: str,
    changes: dict[str, Any],
    staff_id: int | None,
    reason: str | None = None,
) -> None:
    code = resolve_code(connection, "inventory_change_logs")
    connection.execute(
        """
        INSERT INTO inventory_change_logs
            (code, entity_type, entity_id, entity_code, action, changes, reason, staff_id)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            code,
            entity_type,
            entity["id"],
            entity.get("code"),
            action,
            Jsonb(changes, dumps=_dumps),
            reason,
            staff_id,
        ),
    )


def log_create(
    connection: psycopg.Connection, entity_type: str, row: dict[str, Any], staff_id: int | None
) -> None:
    log_change(
        connection,
        entity_type=entity_type,
        entity=row,
        action="create",
        changes={"after": snapshot(row)},
        staff_id=staff_id,
    )


def log_update(
    connection: psycopg.Connection,
    entity_type: str,
    before: dict[str, Any],
    after: dict[str, Any],
    staff_id: int | None,
    reason: str | None = None,
) -> None:
    changes = diff(snapshot(before), snapshot(after))
    if not changes["after"]:
        return
    action = "update"
    if set(changes["after"]) == {"is_active"}:
        action = "activate" if after["is_active"] else "deactivate"
    log_change(
        connection,
        entity_type=entity_type,
        entity=after,
        action=action,
        changes=changes,
        staff_id=staff_id,
        reason=reason,
    )
