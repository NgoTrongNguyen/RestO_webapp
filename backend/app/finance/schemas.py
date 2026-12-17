from collections import Counter
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Literal, Self

from pydantic import BaseModel, Field, computed_field, model_validator

from .enums import WorkShift
from .placeholders import Invoice, InvoiceLine, MenuItem

VIETNAM_TIMEZONE = timezone(timedelta(hours=7))


class ReportFilters(BaseModel):
    ngay_bat_dau: date
    ngay_ket_thuc: date
    ca_lam: WorkShift = WorkShift.ALL_DAY
    so_khach_min: int = Field(0, ge=0)
    so_khach_max: int | None = Field(None, ge=0)
    gia_hoa_don_min: int = Field(0, ge=0)
    gia_hoa_don_max: int | None = Field(None, ge=0)

    def matches(self, invoice: Invoice) -> bool:
        local_date = invoice.thoi_gian_tt.astimezone(VIETNAM_TIMEZONE).date()
        if not self.ngay_bat_dau <= local_date <= self.ngay_ket_thuc:
            return False
        if self.ca_lam != WorkShift.ALL_DAY and invoice.ca_lam != self.ca_lam:
            return False
        if invoice.so_khach < self.so_khach_min:
            return False
        if self.so_khach_max is not None and invoice.so_khach > self.so_khach_max:
            return False
        if invoice.doanh_thu < self.gia_hoa_don_min:
            return False
        if self.gia_hoa_don_max is not None and invoice.doanh_thu > self.gia_hoa_don_max:
            return False
        return True

    def create_report(self, invoices: list[Invoice]) -> "FinancialReport":
        matched_invoices = sorted(
            (invoice for invoice in invoices if self.matches(invoice)),
            key=lambda invoice: invoice.thoi_gian_tt,
        )
        best_seller = best_selling_item(matched_invoices)
        return FinancialReport(
            bo_loc=self,
            doanh_thu=sum((invoice.doanh_thu for invoice in matched_invoices), Decimal(0)),
            chi_phi=sum((invoice.chi_phi for invoice in matched_invoices), Decimal(0)),
            tong_hoa_don=len(matched_invoices),
            lua_chon_nhieu_nhat=best_seller.name if best_seller else None,
            hoa_don=[
                InvoiceReportItem.model_validate(invoice, from_attributes=True)
                for invoice in matched_invoices
            ],
        )

    @model_validator(mode="after")
    def check_ranges(self) -> Self:
        if self.ngay_bat_dau > self.ngay_ket_thuc:
            raise ValueError("ngay bat dau khong duoc lon hon ngay ket thuc")
        if self.so_khach_max is not None and self.so_khach_min > self.so_khach_max:
            raise ValueError("so khach nho nhat khong duoc lon hon lon nhat")
        if self.gia_hoa_don_max is not None and self.gia_hoa_don_min > self.gia_hoa_don_max:
            raise ValueError("gia tri nho nhat cua hoa don khong the lon hon gia tri lon nhat")
        return self


class InvoiceReportItem(BaseModel):
    id: int
    thoi_gian_tt: datetime
    ca_lam: WorkShift
    so_khach: int = Field(gt=0)
    doanh_thu: Decimal = Field(ge=0)
    chi_phi: Decimal = Field(ge=0)
    dong_hoa_don: list[InvoiceLine] = Field(default_factory=list)

    @computed_field
    @property
    def loi_nhuan(self) -> Decimal:
        return self.doanh_thu - self.chi_phi


class FinancialReport(BaseModel):
    bo_loc: ReportFilters
    doanh_thu: Decimal
    chi_phi: Decimal
    tong_hoa_don: int = Field(ge=0)
    lua_chon_nhieu_nhat: str | None = None
    hoa_don: list[InvoiceReportItem] = Field(default_factory=list)

    @computed_field
    @property
    def loi_nhuan(self) -> Decimal:
        return self.doanh_thu - self.chi_phi


class SampleFinancialReport(FinancialReport):
    data_source: Literal["sample"] = "sample"


def best_selling_item(invoices: list[Invoice]) -> MenuItem | None:
    """Return the highest-selling item, with ties in first-seen order."""
    quantity_by_id: Counter[int] = Counter()
    items_by_id: dict[int, MenuItem] = {}
    for invoice in invoices:
        for line in invoice.dong_hoa_don:
            items_by_id.setdefault(line.item.id, line.item)
            quantity_by_id[line.item.id] += line.so_luong
    if not quantity_by_id:
        return None
    item_id, _ = quantity_by_id.most_common(1)[0]
    return items_by_id[item_id]
