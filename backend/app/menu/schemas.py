from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, field_validator

ItemStatus = Literal["available", "sold_out", "paused"]

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
ImageUrl = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
Price = Annotated[Decimal, Field(gt=0, le=Decimal("9999999999.99"))]


class CategoryInput(BaseModel):
    name: Name


class CategoryView(BaseModel):
    id: int
    name: str
    item_count: int = 0


class MenuItemInput(BaseModel):
    category_id: int = Field(gt=0)
    name: Name
    price: Price
    description: Description | None = None
    image_url: ImageUrl | None = None
    status: ItemStatus = "available"
    is_recommended: bool = False

    @field_validator("price")
    @classmethod
    def finite_price(cls, value: Decimal) -> Decimal:
        if not value.is_finite():
            raise ValueError("Giá không hợp lệ.")
        return value

    @field_validator("image_url")
    @classmethod
    def http_image_url(cls, value: str | None) -> str | None:
        if value and not value.lower().startswith(("http://", "https://")):
            raise ValueError("Địa chỉ hình ảnh phải bắt đầu bằng http:// hoặc https://.")
        return value


class ItemStatusInput(BaseModel):
    status: ItemStatus


class MenuItemView(BaseModel):
    id: int
    category_id: int
    category_name: str
    name: str
    price: Decimal
    description: str | None
    image_url: str | None
    status: ItemStatus
    is_recommended: bool = False
    created_at: datetime
    updated_at: datetime


class MenuView(BaseModel):
    categories: list[CategoryView]
    items: list[MenuItemView]
