from datetime import datetime
from decimal import Decimal
from typing import Annotated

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


class UnitConversion(BaseModel):
    id: int
    code: str
    ingredient_id: int
    ingredient_name: str
    base_unit: str
    unit: str
    factor: Decimal
    created_at: datetime
    updated_at: datetime
