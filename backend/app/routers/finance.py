from typing import Annotated

from fastapi import APIRouter, Query

from ..finance.manager import Manager
from ..finance.sample_data import sample_invoices
from ..finance.schemas import ReportFilters, SampleFinancialReport

router = APIRouter(prefix="/finance", tags=["finance"])


@router.get(
    "/report",
    summary="Xem báo cáo tài chính mẫu",
    description="Tổng hợp hóa đơn mẫu để phát triển và thử nghiệm bộ lọc.",
)
def get_report(filters: Annotated[ReportFilters, Query()]) -> SampleFinancialReport:
    report = Manager().view_report(filters, sample_invoices())
    return SampleFinancialReport.model_validate(report, from_attributes=True)
