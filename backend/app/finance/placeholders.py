"""Sample invoice models for the finance module."""

from decimal import Decimal

from pydantic import AwareDatetime, BaseModel, Field

from .enums import WorkShift


class MenuItem(BaseModel):
    id: int
    name: str


class InvoiceLine(BaseModel):
    item: MenuItem
    quantity: int = Field(gt=0)


class Invoice(BaseModel):
    id: int
    paid_at: AwareDatetime
    work_shift: WorkShift
    guest_count: int = Field(gt=0)
    revenue: Decimal = Field(ge=0)
    cost: Decimal | None = Field(ge=0)
    lines: list[InvoiceLine]
