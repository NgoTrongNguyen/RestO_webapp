from collections import Counter
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, computed_field, model_validator

from .enums import WorkShift
from .placeholders import Invoice, InvoiceLine, MenuItem

VIETNAM_TIMEZONE = timezone(timedelta(hours=7))


class ReportFilters(BaseModel):
    start_date: date
    end_date: date
    work_shift: WorkShift = WorkShift.ALL_DAY
    min_guests: int = Field(0, ge=0)
    max_guests: int | None = Field(None, ge=0)
    min_invoice_amount: int = Field(0, ge=0)
    max_invoice_amount: int | None = Field(None, ge=0)

    def matches(self, invoice: Invoice) -> bool:
        local_date = invoice.paid_at.astimezone(VIETNAM_TIMEZONE).date()
        if not self.start_date <= local_date <= self.end_date:
            return False
        if self.work_shift != WorkShift.ALL_DAY and invoice.work_shift != self.work_shift:
            return False
        if invoice.guest_count < self.min_guests:
            return False
        if self.max_guests is not None and invoice.guest_count > self.max_guests:
            return False
        if invoice.revenue < self.min_invoice_amount:
            return False
        if self.max_invoice_amount is not None and invoice.revenue > self.max_invoice_amount:
            return False
        return True

    def create_report(self, invoices: list[Invoice]) -> "FinancialReport":
        matched_invoices = sorted(
            (invoice for invoice in invoices if self.matches(invoice)),
            key=lambda invoice: invoice.paid_at,
        )
        best_seller = best_selling_item(matched_invoices)
        return FinancialReport(
            filters=self,
            revenue=sum((invoice.revenue for invoice in matched_invoices), Decimal(0)),
            cost=(
                None if any(invoice.cost is None for invoice in matched_invoices)
                else sum((invoice.cost for invoice in matched_invoices), Decimal(0))
            ),
            total_invoices=len(matched_invoices),
            best_selling_item=best_seller.name if best_seller else None,
            invoices=[
                InvoiceReportItem.model_validate(invoice, from_attributes=True)
                for invoice in matched_invoices
            ],
        )

    @model_validator(mode="after")
    def check_ranges(self) -> Self:
        if self.start_date > self.end_date:
            raise ValueError("Ngày bắt đầu không được lớn hơn ngày kết thúc")
        if self.max_guests is not None and self.min_guests > self.max_guests:
            raise ValueError("Số khách tối thiểu không được lớn hơn số khách tối đa")
        if self.max_invoice_amount is not None and self.min_invoice_amount > self.max_invoice_amount:
            raise ValueError("Giá hóa đơn tối thiểu không được lớn hơn giá tối đa")
        return self


class InvoiceReportItem(BaseModel):
    id: int
    paid_at: datetime
    work_shift: WorkShift
    guest_count: int = Field(gt=0)
    revenue: Decimal = Field(ge=0)
    cost: Decimal | None = Field(ge=0)
    lines: list[InvoiceLine] = Field(default_factory=list)

    @computed_field
    @property
    def profit(self) -> Decimal | None:
        return self.revenue - self.cost if self.cost is not None else None


class FinancialReport(BaseModel):
    filters: ReportFilters
    revenue: Decimal
    cost: Decimal | None
    total_invoices: int = Field(ge=0)
    best_selling_item: str | None = None
    data_source: str = "billing"
    invoices: list[InvoiceReportItem] = Field(default_factory=list)

    @computed_field
    @property
    def profit(self) -> Decimal | None:
        return self.revenue - self.cost if self.cost is not None else None


class SampleFinancialReport(FinancialReport):
    data_source: Literal["sample"] = "sample"


class DailyOverview(BaseModel):
    revenue: Decimal
    total_invoices: int = Field(ge=0)


class ReportHistoryItem(BaseModel):
    id: int
    viewed_by: UUID | None = None
    viewed_by_username: str | None = None
    start_date: date
    end_date: date
    work_shift: WorkShift
    min_guests: int
    max_guests: int | None = None
    min_invoice_amount: int
    max_invoice_amount: int | None = None
    revenue: Decimal
    cost: Decimal | None
    profit: Decimal | None
    total_invoices: int
    best_selling_item: str | None = None
    data_source: str
    viewed_at: datetime


def best_selling_item(invoices: list[Invoice]) -> MenuItem | None:
    """Return the highest-selling item, with ties in first-seen order."""
    quantity_by_key: Counter[str] = Counter()
    items_by_key: dict[str, MenuItem] = {}
    for invoice in invoices:
        for line in invoice.lines:
            key = line.item.name.strip().lower()
            items_by_key.setdefault(key, line.item)
            quantity_by_key[key] += line.quantity
    if not quantity_by_key:
        return None
    item_key, _ = quantity_by_key.most_common(1)[0]
    return items_by_key[item_key]
