from fastapi import APIRouter, Depends

from ..auth.security import protect_browser_request
from ..auth.store import require_permission
from ..menu import store
from ..menu.schemas import (
    CategoryInput, CategoryView, ItemStatusInput, MenuItemInput, MenuItemView, MenuView,
)

router = APIRouter(prefix="/menu", tags=["menu"], dependencies=[Depends(protect_browser_request)])
read_menu = require_permission("menu:read")
write_menu = require_permission("menu:write")
change_status = require_permission("menu:status")


@router.get("", response_model=MenuView, summary="Xem thực đơn theo danh mục")
def get_menu(_actor=Depends(read_menu)):
    with store.menu_connection() as connection:
        return store.list_menu(connection)


@router.post("/categories", response_model=CategoryView, status_code=201, summary="Tạo danh mục")
def create_category(payload: CategoryInput, _actor=Depends(write_menu)):
    with store.menu_connection() as connection:
        return store.create_category(connection, payload.name)


@router.put("/categories/{category_id}", response_model=CategoryView, summary="Đổi tên danh mục")
def rename_category(category_id: int, payload: CategoryInput, _actor=Depends(write_menu)):
    with store.menu_connection() as connection:
        return store.rename_category(connection, category_id, payload.name)


@router.delete("/categories/{category_id}", status_code=204, summary="Xóa danh mục trống")
def delete_category(category_id: int, _actor=Depends(write_menu)):
    with store.menu_connection() as connection:
        store.delete_category(connection, category_id)


@router.post("/items", response_model=MenuItemView, status_code=201, summary="Thêm món ăn")
def create_item(payload: MenuItemInput, _actor=Depends(write_menu)):
    with store.menu_connection() as connection:
        return store.create_item(connection, payload)


@router.put("/items/{item_id}", response_model=MenuItemView, summary="Sửa món ăn")
def update_item(item_id: int, payload: MenuItemInput, _actor=Depends(write_menu)):
    with store.menu_connection() as connection:
        return store.update_item(connection, item_id, payload)


@router.patch(
    "/items/{item_id}/status",
    response_model=MenuItemView,
    summary="Cập nhật nhanh trạng thái phục vụ",
)
def set_item_status(item_id: int, payload: ItemStatusInput, _actor=Depends(change_status)):
    with store.menu_connection() as connection:
        return store.set_item_status(connection, item_id, payload.status)


@router.delete("/items/{item_id}", status_code=204, summary="Xóa món ăn")
def delete_item(item_id: int, _actor=Depends(write_menu)):
    with store.menu_connection() as connection:
        store.delete_item(connection, item_id)
