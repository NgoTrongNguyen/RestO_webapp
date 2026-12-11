"""Sample invoice models for the finance module."""

from decimal import Decimal

from pydantic import AwareDatetime, BaseModel, Field

from .enums import WorkShift


class MenuItem(BaseModel):
    id: int
    name: str


class InvoiceLine(BaseModel):
    item: MenuItem
    so_luong: int = Field(gt=0)


class Invoice(BaseModel):
    id: int
    thoi_gian_tt: AwareDatetime
    ca_lam: WorkShift
    so_khach: int = Field(gt=0)
    doanh_thu: Decimal = Field(ge=0)
    chi_phi: Decimal = Field(ge=0)
    dong_hoa_don: list[InvoiceLine]
