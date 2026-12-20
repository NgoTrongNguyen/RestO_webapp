from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

PaymentMethod = Literal["cash", "card", "qr"]


class PayInput(BaseModel):
    method: PaymentMethod
    # Chỉ cần với tiền mặt. Thẻ và QR luôn thu đúng số tiền của đơn.
    received_amount: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)


class OpenOrderView(BaseModel):
    order_id: int
    table_name: str
    total: Decimal
    item_count: int
    unserved_count: int
    opened_at: datetime


class LineView(BaseModel):
    name: str
    unit_price: Decimal
    quantity: int
    line_total: Decimal


class BillView(BaseModel):
    order_id: int
    table_name: str
    total: Decimal
    unserved_count: int
    items: list[LineView]


class InvoiceSummary(BaseModel):
    id: int
    order_id: int
    table_name: str
    total: Decimal
    payment_method: PaymentMethod
    paid_at: datetime


class InvoiceView(InvoiceSummary):
    received_amount: Decimal
    change_amount: Decimal
    items: list[LineView]
