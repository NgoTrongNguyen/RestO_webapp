from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from ..auth.store import require_permission
from ..finance import store
from ..finance.manager import Manager
from ..finance.print import ExcelPrint
from ..finance.schemas import DailyOverview, FinancialReport, ReportFilters, ReportHistoryItem

read_finance = require_permission("finance:read")
router = APIRouter(prefix="/finance", tags=["finance"], dependencies=[Depends(read_finance)])


@router.get("/overview", response_model=DailyOverview, summary="Doanh thu theo ngày")
def get_daily_overview(day: date):
    with store.finance_connection() as connection:
        return store.daily_overview(connection, day)


@router.get(
    "/report",
    response_model=FinancialReport,
    summary="Xem báo cáo tài chính",
    description="Tổng hợp hóa đơn từ phân hệ thanh toán (UC5).",
)
def get_report(
    filters: Annotated[ReportFilters, Query()],
    actor=Depends(read_finance),
):
    with store.finance_connection() as connection:
        invoices = store.list_billing_invoices(connection)
        report = Manager().view_report(filters, invoices)
        result = FinancialReport.model_validate(report, from_attributes=True)
        result.cost = None  # UC4 chưa cung cấp giá vốn thực tế cho UC5.
        store.save_report_history(connection, result, actor["id"])
    return result


@router.get(
    "/report/excel",
    summary="Xuất báo cáo tài chính ra Excel (.xlsx)",
    description="Xuất chi tiết báo cáo và danh sách hóa đơn từ phân hệ thanh toán (UC5) ra file Excel.",
)
def export_report_excel(filters: Annotated[ReportFilters, Query()]):
    with store.finance_connection() as connection:
        invoices = store.list_billing_invoices(connection)
    report = Manager().view_report(filters, invoices)
    result = FinancialReport.model_validate(report, from_attributes=True)
    result.cost = None
    content = ExcelPrint().print(result)
    filename = f"bao-cao-tai-chinh-{filters.start_date}_{filters.end_date}.xlsx"
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get(
    "/reports/history",
    response_model=list[ReportHistoryItem],
    summary="Xem lịch sử các lần xem báo cáo tài chính",
    description="Trả về tối đa 50 lần xem báo cáo gần nhất đã được lưu trong cơ sở dữ liệu.",
)
def get_report_history(limit: Annotated[int, Query(ge=1, le=50)] = 20):
    with store.finance_connection() as connection:
        return store.list_report_history(connection, limit=limit)
