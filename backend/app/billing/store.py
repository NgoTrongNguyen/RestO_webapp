"""Nghiệp vụ UC5: xem hóa đơn tạm tính, thu tiền và lưu hóa đơn.

Mọi hàm nhận một kết nối đang trong giao dịch (xem `billing_connection`). Khi có lỗi nghiệp vụ,
hàm ném HTTPException và giao dịch được hoàn tác, nên không bao giờ có chuyện đã lưu hóa đơn
mà đơn hàng vẫn còn mở.
"""

from contextlib import contextmanager

from fastapi import HTTPException
from psycopg.rows import dict_row

from ..database import connect
from ..orders import store as orders_store

# Món chưa phục vụ xong. Chỉ dùng để cảnh báo thu ngân, không chặn thanh toán.
UNSERVED = ("draft", "waiting", "preparing", "ready")


@contextmanager
def billing_connection():
    with connect() as connection:
        connection.row_factory = dict_row
        yield connection


def _lines(items: list[dict]) -> list[dict]:
    """Chỉ tính các món chưa bị hủy."""
    return [
        {
            "name": item["name"],
            "unit_price": item["unit_price"],
            "quantity": item["quantity"],
            "line_total": item["unit_price"] * item["quantity"],
        }
        for item in items
        if item["status"] != "cancelled"
    ]


def list_open_orders(connection) -> list[dict]:
    return connection.execute(
        """
        SELECT o.id AS order_id, t.name AS table_name, o.created_at AS opened_at,
               COALESCE(sum(i.quantity * i.unit_price) FILTER (WHERE i.status <> 'cancelled'), 0) AS total,
               count(*) FILTER (WHERE i.status <> 'cancelled') AS item_count,
               count(*) FILTER (WHERE i.status IN ('draft', 'waiting', 'preparing', 'ready')) AS unserved_count
        FROM orders o
        JOIN dining_tables t ON t.id = o.table_id
        LEFT JOIN order_items i ON i.order_id = o.id
        WHERE o.status = 'open'
        GROUP BY o.id, t.name
        ORDER BY o.created_at
        """
    ).fetchall()


def get_bill(connection, order_id: int) -> dict:
    order = orders_store.get_order(connection, order_id)  # tự báo 404 nếu không có đơn
    if order["status"] != "open":
        raise HTTPException(409, "Đơn hàng đã được thanh toán hoặc kết thúc.")
    lines = _lines(order["items"])
    return {
        "order_id": order["id"],
        "table_name": order["table_name"],
        "total": sum((line["line_total"] for line in lines), 0),
        "unserved_count": sum(1 for item in order["items"] if item["status"] in UNSERVED),
        "items": lines,
    }


def get_invoice(connection, invoice_id: int) -> dict:
    invoice = connection.execute("SELECT * FROM invoices WHERE id = %s", (invoice_id,)).fetchone()
    if invoice is None:
        raise HTTPException(404, "Không tìm thấy hóa đơn.")
    items = connection.execute(
        """
        SELECT name, unit_price, quantity, unit_price * quantity AS line_total
        FROM invoice_items WHERE invoice_id = %s ORDER BY id
        """,
        (invoice_id,),
    ).fetchall()
    return invoice | {"items": items}


def list_invoices(connection, limit: int = 30) -> list[dict]:
    return connection.execute(
        """
        SELECT id, order_id, table_name, total, payment_method, paid_at
        FROM invoices ORDER BY paid_at DESC LIMIT %s
        """,
        (limit,),
    ).fetchall()


def pay_order(connection, order_id: int, method: str, received_amount, actor_id) -> dict:
    # Khóa đơn để hai thu ngân không thể cùng thanh toán một đơn.
    order = connection.execute(
        "SELECT id, status FROM orders WHERE id = %s FOR UPDATE", (order_id,),
    ).fetchone()
    if order is None:
        raise HTTPException(404, "Không tìm thấy đơn hàng.")
    if order["status"] != "open":
        raise HTTPException(409, "Đơn hàng đã được thanh toán hoặc kết thúc.")

    bill = get_bill(connection, order_id)
    total = bill["total"]
    if total <= 0:
        raise HTTPException(409, "Đơn chưa có món nào để thanh toán.")

    if method == "cash":
        if received_amount is None or received_amount < total:
            raise HTTPException(422, "Tiền khách đưa chưa đủ.")
    else:
        received_amount = total
    change = received_amount - total

    invoice = connection.execute(
        """
        INSERT INTO invoices (order_id, table_name, total, payment_method, received_amount, change_amount, paid_by)
        VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id
        """,
        (order_id, bill["table_name"], total, method, received_amount, change, actor_id),
    ).fetchone()
    for line in bill["items"]:
        connection.execute(
            "INSERT INTO invoice_items (invoice_id, name, unit_price, quantity) VALUES (%s, %s, %s, %s)",
            (invoice["id"], line["name"], line["unit_price"], line["quantity"]),
        )

    # UC2 đóng đơn và chuyển bàn sang "chờ dọn". Báo lỗi 409 nếu còn món chưa gửi bếp,
    # lúc đó cả giao dịch (kể cả hóa đơn vừa tạo) bị hoàn tác.
    orders_store.close_order(connection, order_id)
    return get_invoice(connection, invoice["id"])
