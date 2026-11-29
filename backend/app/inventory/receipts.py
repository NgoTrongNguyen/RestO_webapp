"""Phiếu nhập kho, lô hàng và lịch sử kho của UC4.

Mỗi dòng phiếu tạo đúng một lô. Lô giữ số lượng còn lại để xuất theo FIFO; NSX, HSD và giá tiền
đọc từ dòng phiếu. Tồn hiện tại của nguyên liệu bằng tổng số còn của các lô đang trong kho
và được tính lại trong cùng transaction với mọi thay đổi số lượng.
"""

from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

import psycopg

from .common import (
    RESTAURANT_TIMEZONE,
    InventoryError,
    blank_to_none,
    conflict,
    diff,
    invalid,
    log_change,
    not_found,
    require_fields,
    resolve_code,
    restaurant_today,
    update_row,
)
from .schemas import ReceiptCancel, ReceiptCreate, ReceiptLineUpdate, ReceiptUpdate
from .service import get_ingredient, get_supplier

QUANTITY_STEP = Decimal("0.001")
MAX_QUANTITY = Decimal("999999999.999")
# Lô còn nằm trong kho: tính vào tồn hiện tại, kể cả lô hết hạn đang chờ xử lý.
IN_STOCK_STATUSES = ["in_stock", "disposal_pending"]

RECEIPT_SELECT = """
    SELECT r.*, s.code AS supplier_code, s.name AS supplier_name,
           (SELECT count(*) FROM inventory_receipt_details d WHERE d.receipt_id = r.id)::int AS line_count
    FROM inventory_receipts r
    JOIN inventory_suppliers s ON s.id = r.supplier_id
"""

LINE_SELECT = """
    SELECT d.*, i.code AS ingredient_code, i.name AS ingredient_name, i.base_unit,
           b.id AS batch_id, b.code AS batch_code, b.status AS batch_status,
           b.initial_quantity, b.remaining_quantity,
           (b.status = 'in_stock' AND b.remaining_quantity = b.initial_quantity) AS quantity_editable
    FROM inventory_receipt_details d
    JOIN inventory_ingredients i ON i.id = d.ingredient_id
    JOIN inventory_batches b ON b.receipt_detail_id = d.id
"""


def label(name: str, code: str) -> str:
    return f"{name} ({code})"


@contextmanager
def line_context(line_no: int) -> Iterator[None]:
    """Gắn số dòng vào lỗi để người nhập biết dòng nào sai."""
    try:
        yield
    except InventoryError as error:
        raise error.with_prefix(f"Dòng {line_no}: ") from None


# Kiểm tra dữ liệu


def active_supplier(connection: psycopg.Connection, supplier_id: int) -> dict:
    supplier = get_supplier(connection, supplier_id)
    if not supplier["is_active"]:
        raise invalid(f"Nhà cung cấp {supplier['name']} đang ngừng dùng.")
    return supplier


def active_ingredient(connection: psycopg.Connection, ingredient_id: int) -> dict:
    ingredient = get_ingredient(connection, ingredient_id)
    if not ingredient["is_active"]:
        raise invalid(f"Nguyên liệu {ingredient['name']} đang ngừng dùng.")
    return ingredient


def resolve_unit(connection: psycopg.Connection, ingredient: dict, unit: str) -> tuple[str, Decimal]:
    """Trả về (đơn vị, hệ số ra đơn vị chuẩn). Khác đơn vị chuẩn thì bắt buộc có hệ số quy đổi."""
    if unit.casefold() == ingredient["base_unit"].casefold():
        return ingredient["base_unit"], Decimal(1)
    row = connection.execute(
        """
        SELECT unit, factor FROM inventory_unit_conversions
        WHERE ingredient_id = %s AND lower(btrim(unit)) = lower(btrim(%s)) AND is_active
        """,
        (ingredient["id"], unit),
    ).fetchone()
    if row is None:
        raise invalid(
            f'Nguyên liệu {ingredient["name"]} chưa có hệ số quy đổi cho đơn vị "{unit}". '
            "Thêm hệ số ở tab Nguyên liệu trước khi nhập."
        )
    return row["unit"], row["factor"]


def base_quantity(input_quantity: Decimal, factor: Decimal) -> Decimal:
    quantity = (input_quantity * factor).quantize(QUANTITY_STEP, rounding=ROUND_HALF_UP)
    if quantity <= 0:
        raise invalid("Số lượng quy ra đơn vị chuẩn nhỏ hơn 0,001.")
    if quantity > MAX_QUANTITY:
        raise invalid("Số lượng quá lớn.")
    return quantity


def check_dates(manufacture: date, expiry: date, today: date, *, creating: bool) -> None:
    if manufacture > today:
        raise invalid("NSX không được sau ngày hôm nay.")
    if manufacture >= expiry:
        raise invalid("HSD phải sau NSX.")
    if creating and expiry <= today:
        raise invalid("HSD phải sau ngày hôm nay, không nhập hàng đã hết hạn.")


# Ghi lịch sử kho


def add_movement(
    connection: psycopg.Connection,
    *,
    ingredient_id: int,
    batch_id: int,
    movement_type: str,
    quantity_change: Decimal,
    source_ref: str,
    staff_id: int | None,
    reason: str | None = None,
) -> None:
    if quantity_change == 0:
        return
    code = resolve_code(connection, "inventory_stock_movements")
    connection.execute(
        """
        INSERT INTO inventory_stock_movements
            (code, ingredient_id, batch_id, movement_type, quantity_change,
             reason, source_type, source_ref, staff_id)
        VALUES (%s, %s, %s, %s, %s, %s, 'receipt', %s, %s)
        """,
        (code, ingredient_id, batch_id, movement_type, quantity_change, reason, source_ref, staff_id),
    )


def refresh_stock(connection: psycopg.Connection, ingredient_ids: Iterable[int]) -> None:
    connection.execute(
        """
        UPDATE inventory_ingredients i
        SET current_stock = COALESCE((
                SELECT sum(b.remaining_quantity) FROM inventory_batches b
                WHERE b.ingredient_id = i.id AND b.status = ANY(%(statuses)s)
            ), 0),
            updated_at = now()
        WHERE i.id = ANY(%(ids)s)
        """,
        {"ids": sorted(set(ingredient_ids)), "statuses": IN_STOCK_STATUSES},
    )


# Đọc phiếu


def list_receipts(connection: psycopg.Connection, include_cancelled: bool) -> list[dict]:
    return connection.execute(
        RECEIPT_SELECT
        + " WHERE %(all)s OR r.status = 'active' ORDER BY r.received_at DESC, r.id DESC",
        {"all": include_cancelled},
    ).fetchall()


def get_receipt(connection: psycopg.Connection, receipt_id: int) -> dict:
    receipt = connection.execute(RECEIPT_SELECT + " WHERE r.id = %s", (receipt_id,)).fetchone()
    if receipt is None:
        raise not_found("Không tìm thấy phiếu nhập.")
    lines = connection.execute(
        LINE_SELECT + " WHERE d.receipt_id = %s ORDER BY d.line_no", (receipt_id,)
    ).fetchall()
    receipt["lines"] = lines
    receipt["cancellable"] = receipt["status"] == "active" and all(
        line["quantity_editable"] for line in lines
    )
    return receipt


def lock_active_receipt(connection: psycopg.Connection, receipt_id: int) -> dict:
    receipt = connection.execute(
        "SELECT * FROM inventory_receipts WHERE id = %s FOR UPDATE", (receipt_id,)
    ).fetchone()
    if receipt is None:
        raise not_found("Không tìm thấy phiếu nhập.")
    if receipt["status"] != "active":
        raise conflict("Phiếu nhập đã bị hủy, không thay đổi được nữa.")
    return receipt


def line_snapshot(line: dict[str, Any]) -> dict[str, Any]:
    return {
        "ingredient": label(line["ingredient_name"], line["ingredient_code"]),
        "unit": line["input_unit"],
        "quantity": line["input_quantity"],
        "base_quantity": f"{line['quantity']} {line['base_unit']}",
        "amount": line["line_amount"],
        "manufacture_date": line["manufacture_date"],
        "expiry_date": line["expiry_date"],
    }


def receipt_snapshot(receipt: dict[str, Any]) -> dict[str, Any]:
    return {
        "supplier": label(receipt["supplier_name"], receipt["supplier_code"]),
        "received_at": receipt["received_at"],
        "total_amount": receipt["total_amount"],
        "note": receipt["note"],
        "lines": [
            {"code": line["code"], "batch": line["batch_code"], **line_snapshot(line)}
            for line in receipt["lines"]
        ],
    }


# Lập, sửa, hủy phiếu


def create_receipt(connection: psycopg.Connection, payload: ReceiptCreate, staff_id: int | None) -> dict:
    supplier = active_supplier(connection, payload.supplier_id)
    today = restaurant_today(connection)

    prepared = []
    for line_no, line in enumerate(payload.lines, start=1):
        with line_context(line_no):
            ingredient = active_ingredient(connection, line.ingredient_id)
            unit, factor = resolve_unit(connection, ingredient, line.unit)
            quantity = base_quantity(line.quantity, factor)
            check_dates(line.manufacture_date, line.expiry_date, today, creating=True)
        prepared.append((line_no, line, ingredient, unit, factor, quantity))

    total = sum((line.amount for line in payload.lines), Decimal(0))
    receipt = connection.execute(
        """
        INSERT INTO inventory_receipts (code, supplier_id, total_amount, note, created_by_staff_id)
        VALUES (%s, %s, %s, %s, %s)
        RETURNING *
        """,
        (
            resolve_code(connection, "inventory_receipts"),
            supplier["id"],
            total,
            blank_to_none(payload.note),
            staff_id,
        ),
    ).fetchone()

    for line_no, line, ingredient, unit, factor, quantity in prepared:
        detail = connection.execute(
            """
            INSERT INTO inventory_receipt_details
                (code, receipt_id, line_no, ingredient_id, input_unit, input_quantity,
                 conversion_factor, quantity, line_amount, manufacture_date, expiry_date)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                f"{receipt['code']}-{line_no}",
                receipt["id"],
                line_no,
                ingredient["id"],
                unit,
                line.quantity,
                factor,
                quantity,
                line.amount,
                line.manufacture_date,
                line.expiry_date,
            ),
        ).fetchone()
        batch = connection.execute(
            """
            INSERT INTO inventory_batches
                (code, receipt_detail_id, ingredient_id, received_at, initial_quantity, remaining_quantity)
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                resolve_code(connection, "inventory_batches"),
                detail["id"],
                ingredient["id"],
                receipt["received_at"],
                quantity,
                quantity,
            ),
        ).fetchone()
        add_movement(
            connection,
            ingredient_id=ingredient["id"],
            batch_id=batch["id"],
            movement_type="receipt",
            quantity_change=quantity,
            source_ref=receipt["code"],
            staff_id=staff_id,
        )

    refresh_stock(connection, (item[2]["id"] for item in prepared))
    created = get_receipt(connection, receipt["id"])
    log_change(
        connection,
        entity_type="receipt",
        entity=created,
        action="create",
        changes={"after": receipt_snapshot(created)},
        staff_id=staff_id,
    )
    return created


def update_receipt(
    connection: psycopg.Connection, receipt_id: int, payload: ReceiptUpdate, staff_id: int | None
) -> dict:
    receipt = lock_active_receipt(connection, receipt_id)
    current = get_receipt(connection, receipt_id)
    changes = payload.model_dump(exclude_unset=True, exclude={"reason"})
    require_fields(changes, "supplier_id")

    updates: dict[str, Any] = {}
    before: dict[str, Any] = {}
    after: dict[str, Any] = {}
    if "supplier_id" in changes and changes["supplier_id"] != receipt["supplier_id"]:
        supplier = active_supplier(connection, changes["supplier_id"])
        updates["supplier_id"] = supplier["id"]
        before["supplier"] = label(current["supplier_name"], current["supplier_code"])
        after["supplier"] = label(supplier["name"], supplier["code"])
        # Giữ mã số để biết NCC cũ đã từng xuất hiện trên phiếu (khi đó không xóa NCC đó được).
        before["supplier_id"] = receipt["supplier_id"]
        after["supplier_id"] = supplier["id"]
    if "note" in changes:
        note = blank_to_none(changes["note"])
        if note != receipt["note"]:
            updates["note"] = note
            before["note"] = receipt["note"]
            after["note"] = note
    if not updates:
        raise invalid("Không có thay đổi nào.")

    update_row(connection, "inventory_receipts", receipt_id, updates)
    log_change(
        connection,
        entity_type="receipt",
        entity=receipt,
        action="update",
        changes={"before": before, "after": after},
        reason=payload.reason,
        staff_id=staff_id,
    )
    return get_receipt(connection, receipt_id)


def update_receipt_line(
    connection: psycopg.Connection,
    receipt_id: int,
    line_id: int,
    payload: ReceiptLineUpdate,
    staff_id: int | None,
) -> dict:
    receipt = lock_active_receipt(connection, receipt_id)
    line = connection.execute(
        LINE_SELECT + " WHERE d.id = %s AND d.receipt_id = %s FOR UPDATE OF d, b",
        (line_id, receipt_id),
    ).fetchone()
    if line is None:
        raise not_found("Không tìm thấy dòng phiếu nhập.")
    changes = payload.model_dump(exclude_unset=True, exclude={"reason"})
    require_fields(changes, *changes)

    ingredient = get_ingredient(connection, line["ingredient_id"])
    if changes.get("ingredient_id", line["ingredient_id"]) != line["ingredient_id"]:
        ingredient = active_ingredient(connection, changes["ingredient_id"])
    ingredient_changed = ingredient["id"] != line["ingredient_id"]

    unit_text = changes.get("unit", line["input_unit"])
    unit_changed = ingredient_changed or unit_text.casefold() != line["input_unit"].casefold()
    if unit_changed:
        unit, factor = resolve_unit(connection, ingredient, unit_text)
    else:
        unit, factor = line["input_unit"], line["conversion_factor"]

    input_quantity = changes.get("quantity", line["input_quantity"])
    quantity_related = ingredient_changed or unit_changed or input_quantity != line["input_quantity"]
    if quantity_related and not line["quantity_editable"]:
        raise conflict(
            f"Lô {line['batch_code']} đã được xuất hoặc đang chờ xử lý, "
            "không sửa được nguyên liệu, đơn vị hay số lượng."
        )
    quantity = base_quantity(input_quantity, factor) if quantity_related else line["quantity"]

    amount = changes.get("amount", line["line_amount"])
    manufacture = changes.get("manufacture_date", line["manufacture_date"])
    expiry = changes.get("expiry_date", line["expiry_date"])
    if manufacture != line["manufacture_date"] or expiry != line["expiry_date"]:
        check_dates(manufacture, expiry, restaurant_today(connection), creating=False)

    candidates = {
        "ingredient_id": ingredient["id"],
        "input_unit": unit,
        "conversion_factor": factor,
        "input_quantity": input_quantity,
        "quantity": quantity,
        "line_amount": amount,
        "manufacture_date": manufacture,
        "expiry_date": expiry,
    }
    detail_updates = {key: value for key, value in candidates.items() if value != line[key]}
    if not detail_updates:
        raise invalid("Không có thay đổi nào.")
    update_row(connection, "inventory_receipt_details", line_id, detail_updates)

    if quantity_related:
        update_row(
            connection,
            "inventory_batches",
            line["batch_id"],
            {"ingredient_id": ingredient["id"], "initial_quantity": quantity, "remaining_quantity": quantity},
        )
        movement = {
            "batch_id": line["batch_id"],
            "movement_type": "receipt_edit",
            "source_ref": receipt["code"],
            "staff_id": staff_id,
            "reason": payload.reason,
        }
        if ingredient_changed:
            add_movement(connection, ingredient_id=line["ingredient_id"], quantity_change=-line["quantity"], **movement)
            add_movement(connection, ingredient_id=ingredient["id"], quantity_change=quantity, **movement)
        else:
            add_movement(connection, ingredient_id=ingredient["id"], quantity_change=quantity - line["quantity"], **movement)
        refresh_stock(connection, (line["ingredient_id"], ingredient["id"]))

    if "line_amount" in detail_updates:
        connection.execute(
            """
            UPDATE inventory_receipts
            SET total_amount = (SELECT sum(line_amount) FROM inventory_receipt_details WHERE receipt_id = %(id)s),
                updated_at = now()
            WHERE id = %(id)s
            """,
            {"id": receipt_id},
        )

    updated = connection.execute(LINE_SELECT + " WHERE d.id = %s", (line_id,)).fetchone()
    log_change(
        connection,
        entity_type="receipt_detail",
        entity=updated,
        action="update",
        changes=diff(line_snapshot(line), line_snapshot(updated)),
        reason=payload.reason,
        staff_id=staff_id,
    )
    return get_receipt(connection, receipt_id)


def cancel_receipt(
    connection: psycopg.Connection, receipt_id: int, payload: ReceiptCancel, staff_id: int | None
) -> dict:
    receipt = lock_active_receipt(connection, receipt_id)
    lines = connection.execute(
        LINE_SELECT + " WHERE d.receipt_id = %s ORDER BY d.line_no FOR UPDATE OF b", (receipt_id,)
    ).fetchall()
    blocked = [line["batch_code"] for line in lines if not line["quantity_editable"]]
    if blocked:
        raise conflict(
            "Không hủy được phiếu vì các lô sau đã được xuất hoặc đang chờ xử lý: " + ", ".join(blocked) + "."
        )

    for line in lines:
        update_row(
            connection,
            "inventory_batches",
            line["batch_id"],
            {"status": "cancelled", "remaining_quantity": Decimal(0)},
        )
        add_movement(
            connection,
            ingredient_id=line["ingredient_id"],
            batch_id=line["batch_id"],
            movement_type="receipt_cancel",
            quantity_change=-line["remaining_quantity"],
            source_ref=receipt["code"],
            staff_id=staff_id,
            reason=payload.reason,
        )
    update_row(connection, "inventory_receipts", receipt_id, {"status": "cancelled"})
    refresh_stock(connection, (line["ingredient_id"] for line in lines))
    log_change(
        connection,
        entity_type="receipt",
        entity=receipt,
        action="cancel",
        changes={"before": {"status": "active"}, "after": {"status": "cancelled"}},
        reason=payload.reason,
        staff_id=staff_id,
    )
    return get_receipt(connection, receipt_id)


# Tồn kho và nhật ký


def list_stock_batches(connection: psycopg.Connection) -> list[dict]:
    """Các lô còn hàng trong kho, xếp theo nguyên liệu rồi thứ tự FIFO."""
    return connection.execute(
        """
        SELECT b.id AS batch_id, b.code AS batch_code, b.status, b.received_at,
               i.id AS ingredient_id, i.code AS ingredient_code, i.name AS ingredient_name, i.base_unit,
               b.initial_quantity, b.remaining_quantity,
               round(d.line_amount * b.remaining_quantity / b.initial_quantity, 2) AS remaining_value,
               d.line_amount, d.manufacture_date, d.expiry_date,
               d.expiry_date - (now() AT TIME ZONE %(tz)s)::date AS days_to_expiry,
               s.id AS supplier_id, s.code AS supplier_code, s.name AS supplier_name,
               r.id AS receipt_id, r.code AS receipt_code, d.id AS receipt_detail_id
        FROM inventory_batches b
        JOIN inventory_receipt_details d ON d.id = b.receipt_detail_id
        JOIN inventory_receipts r ON r.id = d.receipt_id
        JOIN inventory_suppliers s ON s.id = r.supplier_id
        JOIN inventory_ingredients i ON i.id = b.ingredient_id
        WHERE b.status = ANY(%(statuses)s) AND b.remaining_quantity > 0
        ORDER BY i.name, b.received_at, b.id
        """,
        {"tz": RESTAURANT_TIMEZONE, "statuses": IN_STOCK_STATUSES},
    ).fetchall()


def receipt_history(connection: psycopg.Connection, receipt_id: int) -> list[dict]:
    get_receipt(connection, receipt_id)
    return connection.execute(
        """
        SELECT * FROM inventory_change_logs
        WHERE (entity_type = 'receipt' AND entity_id = %(id)s)
           OR (entity_type = 'receipt_detail' AND entity_id IN (
                SELECT id FROM inventory_receipt_details WHERE receipt_id = %(id)s))
        ORDER BY occurred_at, id
        """,
        {"id": receipt_id},
    ).fetchall()


def list_change_logs(
    connection: psycopg.Connection, entity_type: str | None, entity_id: int | None, limit: int
) -> list[dict]:
    return connection.execute(
        """
        SELECT * FROM inventory_change_logs
        WHERE (%(type)s::text IS NULL OR entity_type = %(type)s)
          AND (%(id)s::bigint IS NULL OR entity_id = %(id)s)
        ORDER BY occurred_at DESC, id DESC
        LIMIT %(limit)s
        """,
        {"type": entity_type, "id": entity_id, "limit": limit},
    ).fetchall()
