"""Nghiệp vụ UC2: bàn ăn, đặt bàn, đơn hàng và điều phối món xuống bếp.

Mọi hàm nhận một kết nối đang trong giao dịch (xem `orders_connection`). Khi có lỗi nghiệp vụ,
hàm ném HTTPException và giao dịch được hoàn tác.
"""

from contextlib import contextmanager

from fastapi import HTTPException
from psycopg.errors import UniqueViolation
from psycopg.rows import dict_row

from ..database import connect

# Món gửi bếp quá thời gian này mà chưa xong thì bị cảnh báo đỏ.
LATE_AFTER_SECONDS = 20 * 60
# Món bị hủy khi bếp đã bắt đầu làm vẫn hiện trên màn hình bếp trong khoảng thời gian này.
CANCEL_NOTICE_MINUTES = 10

ITEM_FIELDS = """
    i.id, i.menu_item_id, i.name, i.unit_price, i.quantity, i.note, i.status, i.sent_at,
    i.cancel_reason, i.cancelled_from,
    CASE WHEN i.status IN ('waiting', 'preparing')
         THEN floor(extract(epoch FROM now() - i.sent_at))::int END AS waiting_seconds
"""
NEXT_STATUS = {"preparing": "waiting", "ready": "preparing", "served": "ready"}
MENU_UNAVAILABLE = {"sold_out": "Món đã hết.", "paused": "Món đang tạm ngừng."}


@contextmanager
def orders_connection():
    with connect() as connection:
        connection.row_factory = dict_row
        yield connection


def _is_late(row: dict) -> dict:
    seconds = row["waiting_seconds"]
    return row | {"late": seconds is not None and seconds >= LATE_AFTER_SECONDS}


# ---------------------------------------------------------------- bàn ăn


def list_tables(connection) -> list[dict]:
    rows = connection.execute(
        f"""
        SELECT t.id, t.name, t.seats, t.status,
               o.id AS order_id,
               COALESCE((SELECT sum(i.quantity * i.unit_price) FROM order_items i
                         WHERE i.order_id = o.id AND i.status <> 'cancelled'), 0) AS order_total,
               (SELECT count(*) FROM order_items i
                WHERE i.order_id = o.id AND i.status = 'ready') AS ready_count,
               (SELECT count(*) FROM order_items i
                WHERE i.order_id = o.id AND i.status IN ('waiting', 'preparing')
                  AND now() - i.sent_at >= make_interval(secs => {LATE_AFTER_SECONDS})) AS late_count,
               r.id AS reservation_id, r.customer_name, r.phone, r.party_size, r.arrival_time
        FROM dining_tables t
        LEFT JOIN orders o ON o.table_id = t.id AND o.status = 'open'
        LEFT JOIN reservations r ON r.table_id = t.id AND r.status = 'active'
        ORDER BY t.id
        """
    ).fetchall()
    tables = []
    for row in rows:
        reservation = None
        if row["reservation_id"] is not None:
            reservation = {
                "id": row["reservation_id"], "table_id": row["id"],
                "customer_name": row["customer_name"], "phone": row["phone"],
                "party_size": row["party_size"], "arrival_time": row["arrival_time"],
            }
        tables.append({
            key: row[key] for key in
            ("id", "name", "seats", "status", "order_id", "order_total", "ready_count", "late_count")
        } | {"reservation": reservation})
    return tables


def create_table(connection, name: str, seats: int) -> dict:
    try:
        row = connection.execute(
            "INSERT INTO dining_tables (name, seats) VALUES (%s, %s) RETURNING id, name, seats, status",
            (name, seats),
        ).fetchone()
    except UniqueViolation:
        raise HTTPException(409, "Tên bàn đã tồn tại.") from None
    return row | {"order_id": None, "order_total": 0, "ready_count": 0, "late_count": 0, "reservation": None}


def _lock_table(connection, table_id: int) -> dict:
    table = connection.execute(
        "SELECT id, name, status FROM dining_tables WHERE id = %s FOR UPDATE", (table_id,),
    ).fetchone()
    if table is None:
        raise HTTPException(404, "Không tìm thấy bàn.")
    return table


def mark_table_clean(connection, table_id: int) -> None:
    table = _lock_table(connection, table_id)
    if table["status"] != "needs_cleaning":
        raise HTTPException(409, "Bàn này không ở trạng thái chờ dọn.")
    connection.execute("UPDATE dining_tables SET status = 'available' WHERE id = %s", (table_id,))


# ---------------------------------------------------------------- đặt bàn


def create_reservation(connection, payload, actor_id) -> dict:
    table = _lock_table(connection, payload.table_id)
    if table["status"] != "available":
        raise HTTPException(409, "Bàn không còn trống để đặt trước.")
    row = connection.execute(
        """
        INSERT INTO reservations (table_id, customer_name, phone, party_size, arrival_time, created_by)
        VALUES (%s, %s, %s, %s, %s, %s)
        RETURNING id, table_id, customer_name, phone, party_size, arrival_time
        """,
        (payload.table_id, payload.customer_name, payload.phone, payload.party_size,
         payload.arrival_time, actor_id),
    ).fetchone()
    connection.execute("UPDATE dining_tables SET status = 'reserved' WHERE id = %s", (payload.table_id,))
    return row


def _active_reservation(connection, reservation_id: int) -> dict:
    reservation = connection.execute(
        "SELECT id, table_id FROM reservations WHERE id = %s AND status = 'active' FOR UPDATE",
        (reservation_id,),
    ).fetchone()
    if reservation is None:
        raise HTTPException(404, "Không tìm thấy lượt đặt bàn đang chờ.")
    return reservation


def cancel_reservation(connection, reservation_id: int) -> None:
    reservation = _active_reservation(connection, reservation_id)
    _lock_table(connection, reservation["table_id"])
    connection.execute("UPDATE reservations SET status = 'cancelled' WHERE id = %s", (reservation_id,))
    connection.execute(
        "UPDATE dining_tables SET status = 'available' WHERE id = %s AND status = 'reserved'",
        (reservation["table_id"],),
    )


def seat_reservation(connection, reservation_id: int, actor_id) -> int:
    reservation = _active_reservation(connection, reservation_id)
    table = _lock_table(connection, reservation["table_id"])
    if table["status"] != "reserved":
        raise HTTPException(409, "Bàn không còn ở trạng thái đã đặt.")
    connection.execute("UPDATE reservations SET status = 'seated' WHERE id = %s", (reservation_id,))
    return _start_order(connection, table["id"], actor_id)


# ---------------------------------------------------------------- đơn hàng


def _start_order(connection, table_id: int, actor_id) -> int:
    order = connection.execute(
        "INSERT INTO orders (table_id, created_by) VALUES (%s, %s) RETURNING id", (table_id, actor_id),
    ).fetchone()
    connection.execute("UPDATE dining_tables SET status = 'occupied' WHERE id = %s", (table_id,))
    return order["id"]


def open_order(connection, table_id: int, actor_id) -> int:
    table = _lock_table(connection, table_id)
    if table["status"] == "reserved":
        raise HTTPException(409, "Bàn đã được đặt trước. Hãy dùng thao tác khách đã đến.")
    if table["status"] != "available":
        raise HTTPException(409, "Bàn này chưa sẵn sàng để nhận khách.")
    return _start_order(connection, table_id, actor_id)


def _lock_order(connection, order_id: int, *, require_open: bool = True) -> dict:
    order = connection.execute(
        "SELECT id, table_id, status FROM orders WHERE id = %s FOR UPDATE", (order_id,),
    ).fetchone()
    if order is None:
        raise HTTPException(404, "Không tìm thấy đơn hàng.")
    if require_open and order["status"] != "open":
        raise HTTPException(409, "Đơn hàng đã kết thúc.")
    return order


def get_order(connection, order_id: int) -> dict:
    order = connection.execute(
        """
        SELECT o.id, o.table_id, t.name AS table_name, o.status
        FROM orders o JOIN dining_tables t ON t.id = o.table_id WHERE o.id = %s
        """,
        (order_id,),
    ).fetchone()
    if order is None:
        raise HTTPException(404, "Không tìm thấy đơn hàng.")
    items = [
        _is_late(row) for row in connection.execute(
            f"SELECT {ITEM_FIELDS} FROM order_items i WHERE i.order_id = %s ORDER BY i.id", (order_id,),
        ).fetchall()
    ]
    total = sum((i["quantity"] * i["unit_price"] for i in items if i["status"] != "cancelled"), 0)
    return order | {"total": total, "items": items}


def add_item(connection, order_id: int, payload) -> None:
    _lock_order(connection, order_id)
    menu_item = connection.execute(
        "SELECT id, name, price, status FROM menu_items WHERE id = %s FOR SHARE", (payload.menu_item_id,),
    ).fetchone()
    if menu_item is None:
        raise HTTPException(404, "Không tìm thấy món trong thực đơn.")
    if menu_item["status"] != "available":
        raise HTTPException(409, MENU_UNAVAILABLE[menu_item["status"]])
    connection.execute(
        """
        INSERT INTO order_items (order_id, menu_item_id, name, unit_price, quantity, note)
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (order_id, menu_item["id"], menu_item["name"], menu_item["price"],
         payload.quantity, payload.note or None),
    )


def send_to_kitchen(connection, order_id: int) -> None:
    """Gửi các món mới (nháp) xuống bếp. Món đã gửi trước đó không bị gửi lại."""
    _lock_order(connection, order_id)
    connection.execute(
        """
        SELECT id FROM menu_items WHERE id IN (
            SELECT menu_item_id FROM order_items WHERE order_id = %s AND status = 'draft'
        ) ORDER BY id FOR SHARE
        """,
        (order_id,),
    )
    drafts = connection.execute(
        """
        SELECT i.id, i.name, m.status AS menu_status
        FROM order_items i LEFT JOIN menu_items m ON m.id = i.menu_item_id
        WHERE i.order_id = %s AND i.status = 'draft' ORDER BY i.id
        """,
        (order_id,),
    ).fetchall()
    if not drafts:
        raise HTTPException(409, "Chưa có món mới để gửi bếp.")
    unavailable = [d["name"] for d in drafts if d["menu_status"] != "available"]
    if unavailable:
        raise HTTPException(409, "Món không còn phục vụ: " + ", ".join(unavailable) + ".")
    connection.execute(
        "UPDATE order_items SET status = 'waiting', sent_at = now() WHERE order_id = %s AND status = 'draft'",
        (order_id,),
    )


def _lock_item(connection, item_id: int) -> dict:
    """Khóa đơn trước rồi mới khóa món, cùng thứ tự với các thao tác khác trên đơn."""
    found = connection.execute("SELECT order_id FROM order_items WHERE id = %s", (item_id,)).fetchone()
    if found is None:
        raise HTTPException(404, "Không tìm thấy món trong đơn.")
    _lock_order(connection, found["order_id"])
    item = connection.execute(
        "SELECT id, order_id, status FROM order_items WHERE id = %s AND order_id = %s FOR UPDATE",
        (item_id, found["order_id"]),
    ).fetchone()
    if item is None:
        raise HTTPException(409, "Đơn hàng vừa thay đổi. Hãy tải lại.")
    return item


def set_item_status(connection, item_id: int, new_status: str) -> int:
    item = _lock_item(connection, item_id)
    if item["status"] != NEXT_STATUS[new_status]:
        raise HTTPException(409, "Trạng thái món không thể chuyển như vậy.")
    served = ", served_at = now()" if new_status == "served" else ""
    connection.execute(f"UPDATE order_items SET status = %s{served} WHERE id = %s", (new_status, item_id))
    return item["order_id"]


def cancel_item(connection, item_id: int, reason: str | None, actor_id, can_approve: bool) -> int:
    item = _lock_item(connection, item_id)
    status = item["status"]
    if status in ("served", "cancelled"):
        raise HTTPException(409, "Món đã phục vụ hoặc đã hủy, không thể hủy.")
    if status == "draft":
        connection.execute("DELETE FROM order_items WHERE id = %s", (item_id,))
        return item["order_id"]
    if status in ("preparing", "ready"):
        if not can_approve:
            raise HTTPException(403, "Bếp đang chế biến món này. Cần quản lý xác nhận để hủy.")
        if not reason:
            raise HTTPException(422, "Cần nhập lý do hủy món.")
    connection.execute(
        """
        UPDATE order_items SET status = 'cancelled', cancelled_at = now(), cancelled_by = %s,
               cancelled_from = %s, cancel_reason = %s WHERE id = %s
        """,
        (actor_id, status, reason, item_id),
    )
    return item["order_id"]


def move_order(connection, order_id: int, target_table_id: int) -> None:
    order = _lock_order(connection, order_id)
    if target_table_id == order["table_id"]:
        raise HTTPException(409, "Đơn đang ở bàn này.")
    tables = {}
    for table_id in sorted({order["table_id"], target_table_id}):
        tables[table_id] = _lock_table(connection, table_id)
    if tables[target_table_id]["status"] != "available":
        raise HTTPException(409, "Bàn đích phải đang trống.")
    connection.execute("UPDATE orders SET table_id = %s WHERE id = %s", (target_table_id, order_id))
    connection.execute("UPDATE dining_tables SET status = 'occupied' WHERE id = %s", (target_table_id,))
    connection.execute("UPDATE dining_tables SET status = 'needs_cleaning' WHERE id = %s", (order["table_id"],))


def merge_order(connection, order_id: int, target_table_id: int) -> int:
    """Gộp toàn bộ món của đơn này sang đơn đang mở ở bàn đích. Trả về mã đơn đích."""
    target = connection.execute(
        "SELECT id FROM orders WHERE table_id = %s AND status = 'open'", (target_table_id,),
    ).fetchone()
    if target is None:
        raise HTTPException(409, "Bàn đích chưa có đơn đang mở để gộp.")
    if target["id"] == order_id:
        raise HTTPException(409, "Không thể gộp đơn vào chính nó.")
    locked = {oid: _lock_order(connection, oid) for oid in sorted((order_id, target["id"]))}
    if locked[target["id"]]["table_id"] != target_table_id:
        raise HTTPException(409, "Đơn ở bàn đích vừa thay đổi. Hãy tải lại.")
    connection.execute("UPDATE order_items SET order_id = %s WHERE order_id = %s", (target["id"], order_id))
    connection.execute("UPDATE orders SET status = 'merged', closed_at = now() WHERE id = %s", (order_id,))
    connection.execute(
        "UPDATE dining_tables SET status = 'needs_cleaning' WHERE id = %s", (locked[order_id]["table_id"],),
    )
    return target["id"]


def close_order(connection, order_id: int) -> None:
    """Kết thúc đơn và trả bàn. Tạm thời do UC2 cung cấp; UC5 sẽ gọi bước này sau khi thanh toán."""
    order = _lock_order(connection, order_id)
    drafts = connection.execute(
        "SELECT 1 FROM order_items WHERE order_id = %s AND status = 'draft' LIMIT 1", (order_id,),
    ).fetchone()
    if drafts:
        raise HTTPException(409, "Còn món chưa gửi bếp. Hãy gửi hoặc xóa trước khi kết thúc đơn.")
    _lock_table(connection, order["table_id"])
    connection.execute("UPDATE orders SET status = 'closed', closed_at = now() WHERE id = %s", (order_id,))
    connection.execute("UPDATE dining_tables SET status = 'needs_cleaning' WHERE id = %s", (order["table_id"],))


# ---------------------------------------------------------------- bếp và thực đơn


def kitchen_items(connection) -> list[dict]:
    rows = connection.execute(
        f"""
        SELECT i.id, o.id AS order_id, t.name AS table_name, i.name, i.quantity, i.note, i.status,
               i.sent_at, i.cancel_reason, i.cancelled_from,
               CASE WHEN i.status IN ('waiting', 'preparing')
                    THEN floor(extract(epoch FROM now() - i.sent_at))::int END AS waiting_seconds
        FROM order_items i
        JOIN orders o ON o.id = i.order_id
        JOIN dining_tables t ON t.id = o.table_id
        WHERE o.status = 'open' AND (
            i.status IN ('waiting', 'preparing', 'ready')
            OR (i.status = 'cancelled' AND i.cancelled_from IN ('preparing', 'ready')
                AND i.cancelled_at > now() - make_interval(mins => {CANCEL_NOTICE_MINUTES}))
        )
        ORDER BY i.sent_at, i.id
        """
    ).fetchall()
    return [_is_late(row) for row in rows]


def list_menu(connection) -> list[dict]:
    return connection.execute(
        """
        SELECT m.id, m.name, m.price, m.status, m.is_recommended, c.name AS category
        FROM menu_items m JOIN menu_categories c ON c.id = m.category_id
        ORDER BY c.name, m.name
        """
    ).fetchall()
