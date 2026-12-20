from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints

TableStatus = Literal["available", "occupied", "reserved", "needs_cleaning"]
ItemStatus = Literal["draft", "waiting", "preparing", "ready", "served", "cancelled"]

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
Phone = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\+?[0-9 .\-]{8,15}$")]


class TableInput(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
    seats: int = Field(ge=1, le=50)


class ReservationInput(BaseModel):
    table_id: int
    customer_name: Name
    phone: Phone
    party_size: int = Field(ge=1, le=100)
    arrival_time: AwareDatetime


class OrderItemInput(BaseModel):
    menu_item_id: int
    quantity: int = Field(ge=1, le=99)
    note: Note | None = None


class ItemStatusInput(BaseModel):
    status: Literal["preparing", "ready", "served"]


class CancelInput(BaseModel):
    reason: Note | None = None


class TargetTableInput(BaseModel):
    target_table_id: int


class ReservationView(BaseModel):
    id: int
    table_id: int
    customer_name: str
    phone: str
    party_size: int
    arrival_time: datetime


class TableView(BaseModel):
    id: int
    name: str
    seats: int
    status: TableStatus
    order_id: int | None = None
    order_total: Decimal = Decimal(0)
    ready_count: int = 0
    late_count: int = 0
    reservation: ReservationView | None = None


class OrderItemView(BaseModel):
    id: int
    menu_item_id: int | None
    name: str
    unit_price: Decimal
    quantity: int
    note: str | None
    status: ItemStatus
    sent_at: datetime | None
    waiting_seconds: int | None
    late: bool
    cancel_reason: str | None
    cancelled_from: str | None


class OrderView(BaseModel):
    id: int
    table_id: int
    table_name: str
    status: Literal["open", "closed", "merged"]
    total: Decimal
    items: list[OrderItemView]


class KitchenItemView(BaseModel):
    id: int
    order_id: int
    table_name: str
    name: str
    quantity: int
    note: str | None
    status: ItemStatus
    sent_at: datetime
    waiting_seconds: int | None
    late: bool
    cancel_reason: str | None
    cancelled_from: str | None


class MenuChoice(BaseModel):
    id: int
    name: str
    price: Decimal
    status: Literal["available", "sold_out", "paused"]
    category: str
    is_recommended: bool = False
