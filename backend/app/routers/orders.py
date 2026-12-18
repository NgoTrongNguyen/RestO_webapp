from fastapi import APIRouter, Depends

from ..auth.security import protect_browser_request
from ..auth.store import require_permission
from ..orders import store
from ..orders.schemas import (
    CancelInput, ItemStatusInput, KitchenItemView, MenuChoice, OrderItemInput, OrderView,
    ReservationInput, ReservationView, TableInput, TableView, TargetTableInput,
)

router = APIRouter(prefix="/orders", tags=["orders"], dependencies=[Depends(protect_browser_request)])
staff = require_permission("orders:write")
manager = require_permission("orders:manage")


@router.get("/menu", response_model=list[MenuChoice])
def list_menu(_actor=Depends(staff)):
    with store.orders_connection() as connection:
        return store.list_menu(connection)


@router.get("/tables", response_model=list[TableView])
def list_tables(_actor=Depends(staff)):
    with store.orders_connection() as connection:
        return store.list_tables(connection)


@router.post("/tables", response_model=TableView, status_code=201)
def create_table(payload: TableInput, _actor=Depends(manager)):
    with store.orders_connection() as connection:
        return store.create_table(connection, payload.name, payload.seats)


@router.post("/tables/{table_id}/open", response_model=OrderView, status_code=201)
def open_order(table_id: int, actor=Depends(staff)):
    with store.orders_connection() as connection:
        order_id = store.open_order(connection, table_id, actor["id"])
        return store.get_order(connection, order_id)


@router.post("/tables/{table_id}/clean", status_code=204)
def mark_table_clean(table_id: int, _actor=Depends(staff)):
    with store.orders_connection() as connection:
        store.mark_table_clean(connection, table_id)


@router.post("/reservations", response_model=ReservationView, status_code=201)
def create_reservation(payload: ReservationInput, actor=Depends(staff)):
    with store.orders_connection() as connection:
        return store.create_reservation(connection, payload, actor["id"])


@router.post("/reservations/{reservation_id}/cancel", status_code=204)
def cancel_reservation(reservation_id: int, _actor=Depends(staff)):
    with store.orders_connection() as connection:
        store.cancel_reservation(connection, reservation_id)


@router.post("/reservations/{reservation_id}/seat", response_model=OrderView, status_code=201)
def seat_reservation(reservation_id: int, actor=Depends(staff)):
    with store.orders_connection() as connection:
        order_id = store.seat_reservation(connection, reservation_id, actor["id"])
        return store.get_order(connection, order_id)


@router.get("/kitchen", response_model=list[KitchenItemView])
def kitchen_items(_actor=Depends(staff)):
    with store.orders_connection() as connection:
        return store.kitchen_items(connection)


@router.patch("/items/{item_id}/status", response_model=OrderView)
def set_item_status(item_id: int, payload: ItemStatusInput, _actor=Depends(staff)):
    with store.orders_connection() as connection:
        order_id = store.set_item_status(connection, item_id, payload.status)
        return store.get_order(connection, order_id)


@router.post("/items/{item_id}/cancel", response_model=OrderView)
def cancel_item(item_id: int, payload: CancelInput, actor=Depends(staff)):
    with store.orders_connection() as connection:
        order_id = store.cancel_item(
            connection, item_id, payload.reason or None, actor["id"],
            "orders:approve_cancel" in actor["permissions"],
        )
        return store.get_order(connection, order_id)


@router.get("/{order_id}", response_model=OrderView)
def get_order(order_id: int, _actor=Depends(staff)):
    with store.orders_connection() as connection:
        return store.get_order(connection, order_id)


@router.post("/{order_id}/items", response_model=OrderView, status_code=201)
def add_item(order_id: int, payload: OrderItemInput, _actor=Depends(staff)):
    with store.orders_connection() as connection:
        store.add_item(connection, order_id, payload)
        return store.get_order(connection, order_id)


@router.post("/{order_id}/send", response_model=OrderView)
def send_to_kitchen(order_id: int, _actor=Depends(staff)):
    with store.orders_connection() as connection:
        store.send_to_kitchen(connection, order_id)
        return store.get_order(connection, order_id)


@router.post("/{order_id}/move", response_model=OrderView)
def move_order(order_id: int, payload: TargetTableInput, _actor=Depends(staff)):
    with store.orders_connection() as connection:
        store.move_order(connection, order_id, payload.target_table_id)
        return store.get_order(connection, order_id)


@router.post("/{order_id}/merge", response_model=OrderView)
def merge_order(order_id: int, payload: TargetTableInput, _actor=Depends(staff)):
    with store.orders_connection() as connection:
        target_order_id = store.merge_order(connection, order_id, payload.target_table_id)
        return store.get_order(connection, target_order_id)


@router.post("/{order_id}/close", response_model=OrderView)
def close_order(order_id: int, _actor=Depends(staff)):
    with store.orders_connection() as connection:
        store.close_order(connection, order_id)
        return store.get_order(connection, order_id)
