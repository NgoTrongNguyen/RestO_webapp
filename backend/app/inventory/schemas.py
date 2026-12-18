from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Code = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Unit = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]
OptionalText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] | None
Quantity = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=3, allow_inf_nan=False)]
Factor = Annotated[Decimal, Field(gt=0, max_digits=14, decimal_places=6, allow_inf_nan=False)]


class InputModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SupplierCreate(InputModel):
    code: Code | None = None
    name: Name
    phone: OptionalText = None
    address: OptionalText = None


class SupplierUpdate(InputModel):
    name: Name | None = None
    phone: OptionalText = None
    address: OptionalText = None
    is_active: bool | None = None


class Supplier(BaseModel):
    id: int
    code: str
    name: str
    phone: str | None
    address: str | None
    is_active: bool
    in_use: bool
    created_at: datetime
    updated_at: datetime


class IngredientCreate(InputModel):
    code: Code | None = None
    name: Name
    base_unit: Unit
    min_stock_level: Quantity = Decimal("0")


class IngredientUpdate(InputModel):
    """Tồn hiện tại không sửa trực tiếp; chỉ thay đổi qua nhập, xuất, kiểm kê."""

    name: Name | None = None
    base_unit: Unit | None = None
    min_stock_level: Quantity | None = None
    is_active: bool | None = None


class Ingredient(BaseModel):
    id: int
    code: str
    name: str
    base_unit: str
    min_stock_level: Decimal
    current_stock: Decimal
    is_active: bool
    in_use: bool
    created_at: datetime
    updated_at: datetime


class UnitConversionCreate(InputModel):
    code: Code | None = None
    ingredient_id: int
    unit: Unit
    factor: Factor


class UnitConversionUpdate(InputModel):
    unit: Unit | None = None
    factor: Factor | None = None
    is_active: bool | None = None


class UnitConversion(BaseModel):
    id: int
    code: str
    ingredient_id: int
    ingredient_name: str
    base_unit: str
    unit: str
    factor: Decimal
    is_active: bool
    in_use: bool
    created_at: datetime
    updated_at: datetime


# Phiếu nhập và lô hàng

PositiveQuantity = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=3, allow_inf_nan=False)]
Money = Annotated[Decimal, Field(gt=0, max_digits=14, decimal_places=2, allow_inf_nan=False)]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class ReceiptLineInput(InputModel):
    ingredient_id: int
    unit: Unit
    quantity: PositiveQuantity
    amount: Money
    manufacture_date: date
    expiry_date: date


class ReceiptCreate(InputModel):
    supplier_id: int
    note: OptionalText = None
    lines: Annotated[list[ReceiptLineInput], Field(min_length=1, max_length=100)]


class ReceiptUpdate(InputModel):
    """Sửa phần đầu phiếu. Bắt buộc ghi lý do."""

    supplier_id: int | None = None
    note: OptionalText = None
    reason: Reason


class ReceiptLineUpdate(InputModel):
    """Sửa một dòng phiếu và lô của nó. Bắt buộc ghi lý do."""

    ingredient_id: int | None = None
    unit: Unit | None = None
    quantity: PositiveQuantity | None = None
    amount: Money | None = None
    manufacture_date: date | None = None
    expiry_date: date | None = None
    reason: Reason


class ReceiptCancel(InputModel):
    reason: Reason


class ReceiptLine(BaseModel):
    id: int
    code: str
    line_no: int
    ingredient_id: int
    ingredient_code: str
    ingredient_name: str
    base_unit: str
    input_unit: str
    input_quantity: Decimal
    conversion_factor: Decimal
    quantity: Decimal
    line_amount: Decimal
    manufacture_date: date
    expiry_date: date
    batch_id: int
    batch_code: str
    batch_status: str
    initial_quantity: Decimal
    remaining_quantity: Decimal
    quantity_editable: bool


class ReceiptSummary(BaseModel):
    id: int
    code: str
    supplier_id: int
    supplier_code: str
    supplier_name: str
    received_at: datetime
    total_amount: Decimal
    status: str
    note: str | None
    created_by_staff_id: UUID | None
    line_count: int
    created_at: datetime
    updated_at: datetime


class Receipt(ReceiptSummary):
    cancellable: bool
    lines: list[ReceiptLine]


class StockBatch(BaseModel):
    batch_id: int
    batch_code: str
    status: str
    received_at: datetime
    ingredient_id: int
    ingredient_code: str
    ingredient_name: str
    base_unit: str
    initial_quantity: Decimal
    remaining_quantity: Decimal
    remaining_value: Decimal
    line_amount: Decimal
    manufacture_date: date
    expiry_date: date
    days_to_expiry: int
    supplier_id: int
    supplier_code: str
    supplier_name: str
    receipt_id: int
    receipt_code: str
    receipt_detail_id: int


class ChangeLog(BaseModel):
    id: int
    code: str
    entity_type: str
    entity_id: int
    entity_code: str | None
    action: str
    changes: dict[str, Any]
    reason: str | None
    staff_id: UUID | None
    occurred_at: datetime
