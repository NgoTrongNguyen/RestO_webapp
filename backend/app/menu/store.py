"""Nghiệp vụ UC1: quản lý danh mục và món ăn của thực đơn.

Mọi hàm nhận một kết nối đang trong giao dịch (xem `menu_connection`). Khi có lỗi nghiệp vụ,
hàm ném HTTPException và giao dịch được hoàn tác.
"""

from contextlib import contextmanager

from fastapi import HTTPException
from psycopg.errors import ForeignKeyViolation, UniqueViolation
from psycopg.rows import dict_row

from ..database import connect

ITEM_FIELDS = """
    i.id, i.category_id, c.name AS category_name, i.name, i.price, i.description,
    i.image_url, i.status, i.is_recommended, i.created_at, i.updated_at
"""
ITEM_SELECT = f"""
    SELECT {ITEM_FIELDS}
    FROM menu_items i JOIN menu_categories c ON c.id = i.category_id
"""


@contextmanager
def menu_connection():
    with connect() as connection:
        connection.row_factory = dict_row
        yield connection


def _normalize_optional(value: str | None) -> str | None:
    value = (value or "").strip()
    return value or None


def _category(connection, category_id: int) -> dict:
    category = connection.execute(
        "SELECT id, name FROM menu_categories WHERE id = %s", (category_id,)
    ).fetchone()
    if category is None:
        raise HTTPException(404, "Không tìm thấy danh mục.")
    return category


def _item(connection, item_id: int, for_update: bool = False) -> dict:
    item = connection.execute(
        f"{ITEM_SELECT} WHERE i.id = %s" + (" FOR UPDATE OF i" if for_update else ""),
        (item_id,),
    ).fetchone()
    if item is None:
        raise HTTPException(404, "Không tìm thấy món ăn.")
    return item


def _ensure_unique_name(connection, category_id: int, name: str, exclude_id: int | None = None) -> None:
    duplicate = connection.execute(
        """
        SELECT 1 FROM menu_items
        WHERE category_id = %s AND lower(btrim(name)) = lower(btrim(%s))
          AND id IS DISTINCT FROM %s
        """,
        (category_id, name, exclude_id),
    ).fetchone()
    if duplicate:
        raise HTTPException(409, "Tên món đã tồn tại trong danh mục này.")


def list_menu(connection) -> dict:
    categories = connection.execute(
        """
        SELECT c.id, c.name, count(i.id) AS item_count
        FROM menu_categories c LEFT JOIN menu_items i ON i.category_id = c.id
        GROUP BY c.id ORDER BY lower(c.name)
        """
    ).fetchall()
    items = connection.execute(
        f"{ITEM_SELECT} ORDER BY lower(c.name), lower(i.name)"
    ).fetchall()
    return {"categories": categories, "items": items}


# ---------------------------------------------------------------- danh mục


def create_category(connection, name: str) -> dict:
    try:
        category = connection.execute(
            "INSERT INTO menu_categories (name) VALUES (%s) RETURNING id, name, 0 AS item_count",
            (name,),
        ).fetchone()
    except UniqueViolation:
        raise HTTPException(409, "Danh mục đã tồn tại.") from None
    return category


def rename_category(connection, category_id: int, name: str) -> dict:
    _category(connection, category_id)
    try:
        return connection.execute(
            """
            UPDATE menu_categories SET name = %s WHERE id = %s
            RETURNING id, name,
              (SELECT count(*) FROM menu_items WHERE category_id = %s) AS item_count
            """,
            (name, category_id, category_id),
        ).fetchone()
    except UniqueViolation:
        raise HTTPException(409, "Danh mục đã tồn tại.") from None


def delete_category(connection, category_id: int) -> None:
    _category(connection, category_id)
    in_use = connection.execute(
        "SELECT 1 FROM menu_items WHERE category_id = %s LIMIT 1", (category_id,)
    ).fetchone()
    if in_use:
        raise HTTPException(409, "Danh mục còn món ăn. Hãy xóa hoặc chuyển các món sang danh mục khác.")
    try:
        connection.execute("DELETE FROM menu_categories WHERE id = %s", (category_id,))
    except ForeignKeyViolation:
        raise HTTPException(409, "Danh mục đang được sử dụng.") from None


# ---------------------------------------------------------------- món ăn


def create_item(connection, payload) -> dict:
    _category(connection, payload.category_id)
    _ensure_unique_name(connection, payload.category_id, payload.name)
    try:
        created = connection.execute(
            "INSERT INTO menu_items (category_id, name, price, description, image_url, status, is_recommended) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id",
            (
                payload.category_id, payload.name, payload.price,
                _normalize_optional(payload.description), _normalize_optional(payload.image_url),
                payload.status, payload.is_recommended,
            ),
        ).fetchone()
    except UniqueViolation:
        raise HTTPException(409, "Tên món đã tồn tại trong danh mục này.") from None
    return _item(connection, created["id"])


def update_item(connection, item_id: int, payload) -> dict:
    _item(connection, item_id, for_update=True)
    _category(connection, payload.category_id)
    _ensure_unique_name(connection, payload.category_id, payload.name, exclude_id=item_id)
    try:
        connection.execute(
            """
            UPDATE menu_items
            SET category_id = %s, name = %s, price = %s, description = %s,
                image_url = %s, status = %s, is_recommended = %s, updated_at = now()
            WHERE id = %s
            """,
            (
                payload.category_id, payload.name, payload.price,
                _normalize_optional(payload.description), _normalize_optional(payload.image_url),
                payload.status, payload.is_recommended, item_id,
            ),
        )
    except UniqueViolation:
        raise HTTPException(409, "Tên món đã tồn tại trong danh mục này.") from None
    return _item(connection, item_id)


def set_item_status(connection, item_id: int, status: str) -> dict:
    _item(connection, item_id, for_update=True)
    connection.execute(
        "UPDATE menu_items SET status = %s, updated_at = now() WHERE id = %s",
        (status, item_id),
    )
    return _item(connection, item_id)


def _in_unpaid_order(connection, item_id: int) -> bool:
    """Chỉ kiểm tra khi UC2 (bảng orders/order_items) đã được hợp nhất vào cơ sở dữ liệu."""
    available = connection.execute(
        """
        SELECT to_regclass('public.orders') IS NOT NULL
           AND to_regclass('public.order_items') IS NOT NULL AS present
        """
    ).fetchone()
    if not available["present"]:
        return False
    return connection.execute(
        """
        SELECT 1 FROM order_items i JOIN orders o ON o.id = i.order_id
        WHERE i.menu_item_id = %s AND i.status <> 'cancelled' AND o.status = 'open'
        LIMIT 1
        """,
        (item_id,),
    ).fetchone() is not None


def delete_item(connection, item_id: int) -> None:
    _item(connection, item_id, for_update=True)
    if _in_unpaid_order(connection, item_id):
        raise HTTPException(
            409,
            "Không thể xóa món ăn đang được phục vụ. Hãy chuyển món sang trạng thái Tạm ngừng "
            "hoặc Hết hàng.",
        )
    try:
        connection.execute("DELETE FROM menu_items WHERE id = %s", (item_id,))
    except ForeignKeyViolation:
        raise HTTPException(
            409,
            "Không thể xóa món ăn đang được sử dụng trong đơn hàng. Hãy chuyển sang trạng thái "
            "Tạm ngừng hoặc Hết hàng.",
        ) from None
