from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ValidationError

from ..auth.store import require_permission
from ..finance import store
from ..finance.enums import WorkShift
from ..finance.manager import Manager
from ..finance.print import ExcelPrint
from ..finance.schemas import DailyOverview, FinancialReport, ReportFilters, ReportHistoryItem

read_finance = require_permission("finance:read")
router = APIRouter(prefix="/finance", tags=["finance"], dependencies=[Depends(read_finance)])

LEGACY_FILTER_NAMES = {
    "ngay_bat_dau": "start_date",
    "ngay_ket_thuc": "end_date",
    "ca_lam": "work_shift",
    "so_khach_min": "min_guests",
    "so_khach_max": "max_guests",
    "gia_hoa_don_min": "min_invoice_amount",
    "gia_hoa_don_max": "max_invoice_amount",
}
LEGACY_SHIFTS = {
    "ca_ngay": "all_day",
    "buoi_sang": "morning",
    "buoi_chieu": "afternoon",
    "buoi_toi": "evening",
}
LEGACY_RESPONSE_NAMES = {
    **{current: legacy for legacy, current in LEGACY_FILTER_NAMES.items()},
    "filters": "bo_loc",
    "revenue": "doanh_thu",
    "cost": "chi_phi",
    "profit": "loi_nhuan",
    "total_invoices": "tong_hoa_don",
    "best_selling_item": "lua_chon_nhieu_nhat",
    "invoices": "hoa_don",
    "paid_at": "thoi_gian_tt",
    "guest_count": "so_khach",
    "lines": "dong_hoa_don",
    "quantity": "so_luong",
}
LEGACY_SHIFT_VALUES = {current: legacy for legacy, current in LEGACY_SHIFTS.items()}


class FinanceQuery(BaseModel):
    start_date: date | None = None
    end_date: date | None = None
    work_shift: WorkShift | None = None
    min_guests: int | None = None
    max_guests: int | None = None
    min_invoice_amount: int | None = None
    max_invoice_amount: int | None = None
    ngay_bat_dau: date | None = None
    ngay_ket_thuc: date | None = None
    ca_lam: Literal["ca_ngay", "buoi_sang", "buoi_chieu", "buoi_toi"] | None = None
    so_khach_min: int | None = None
    so_khach_max: int | None = None
    gia_hoa_don_min: int | None = None
    gia_hoa_don_max: int | None = None

    def to_filters(self) -> tuple[ReportFilters, bool]:
        values = self.model_dump(exclude_none=True)
        legacy = "start_date" not in values and "ngay_bat_dau" in values
        for old, current in LEGACY_FILTER_NAMES.items():
            if old in values and current not in values:
                values[current] = values[old]
        shift = values.get("work_shift")
        if shift in LEGACY_SHIFTS:
            values["work_shift"] = LEGACY_SHIFTS[shift]
        try:
            return ReportFilters.model_validate(values), legacy
        except ValidationError as error:
            raise RequestValidationError(error.errors()) from error


def legacy_response(value):
    if isinstance(value, list):
        return [legacy_response(entry) for entry in value]
    if isinstance(value, dict):
        return {
            LEGACY_RESPONSE_NAMES.get(key, key): (
                LEGACY_SHIFT_VALUES.get(entry, entry) if key == "work_shift" else legacy_response(entry)
            )
            for key, entry in value.items()
        }
    return value


@router.get("/overview", response_model=DailyOverview, summary="Doanh thu theo ngày")
def get_daily_overview(day: date):
    with store.finance_connection() as connection:
        return store.daily_overview(connection, day)


@router.get(
    "/report",
    response_model=FinancialReport,
    summary="Xem báo cáo tài chính",
    description="Tổng hợp hóa đơn từ phân hệ thanh toán (UC5). Hỗ trợ cả bộ tham số tiếng Anh và bộ tham số đã phát hành trước đây.",
)
def get_report(
    query: Annotated[FinanceQuery, Query()],
    actor=Depends(read_finance),
):
    filters, legacy = query.to_filters()
    with store.finance_connection() as connection:
        invoices = store.list_billing_invoices(connection)
        report = Manager().view_report(filters, invoices)
        result = FinancialReport.model_validate(report, from_attributes=True)
        result.cost = None  # UC4 chưa cung cấp giá vốn thực tế cho UC5.
        store.save_report_history(connection, result, actor["id"])
    if legacy:
        return JSONResponse(legacy_response(result.model_dump(mode="json")))
    return result


@router.get(
    "/report/excel",
    summary="Xuất báo cáo tài chính ra Excel (.xlsx)",
    description="Xuất chi tiết báo cáo và danh sách hóa đơn từ phân hệ thanh toán (UC5) ra file Excel.",
)
def export_report_excel(query: Annotated[FinanceQuery, Query()]):
    filters, _legacy = query.to_filters()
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
