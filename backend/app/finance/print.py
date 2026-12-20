from abc import ABC, abstractmethod
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from io import BytesIO
from xml.sax.saxutils import escape
from zipfile import ZIP_DEFLATED, ZipFile

VIETNAM_TIMEZONE = timezone(timedelta(hours=7))
SHIFT_LABELS = {
    "all_day": "Cả ngày",
    "morning": "Buổi sáng",
    "afternoon": "Buổi chiều",
    "evening": "Buổi tối",
}


class Print(ABC):
    """<<interface>> Print. Các lớp cài đặt (PDF, Excel) sẽ viết ở bước xuất báo cáo."""

    @abstractmethod
    def print(self, obj: object) -> bytes:
        """In đối tượng và trả về nội dung tệp."""


def _col_letter(index: int) -> str:
    """Convert 1-based column index to Excel column letters (1 -> A, 27 -> AA)."""
    letters = []
    n = index
    while n > 0:
        n, rem = divmod(n - 1, 26)
        letters.append(chr(65 + rem))
    return "".join(reversed(letters))


def _cell_xml(col_idx: int, row_idx: int, value: object) -> str:
    ref = f"{_col_letter(col_idx)}{row_idx}"
    if value is None or value == "":
        return f'<c r="{ref}"/>'
    if isinstance(value, bool):
        return f'<c r="{ref}" t="b"><v>{1 if value else 0}</v></c>'
    if isinstance(value, (int, float, Decimal)):
        return f'<c r="{ref}"><v>{value}</v></c>'
    text = escape(str(value))
    return f'<c r="{ref}" t="inlineStr"><is><t xml:space="preserve">{text}</t></is></c>'


def _build_sheet_xml(rows: list[list[object]]) -> str:
    row_xml = []
    for r_idx, row in enumerate(rows, start=1):
        cells = "".join(_cell_xml(c_idx, r_idx, val) for c_idx, val in enumerate(row, start=1))
        row_xml.append(f'<row r="{r_idx}">{cells}</row>')
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<sheetData>{"".join(row_xml)}</sheetData>'
        "</worksheet>"
    )


class ExcelPrint(Print):
    """Xuất FinancialReport sang định dạng Excel (.xlsx) không phụ thuộc thư viện ngoài."""

    def print(self, obj: object) -> bytes:
        report = obj
        filters = report.filters
        shift_value = filters.work_shift.value if hasattr(filters.work_shift, "value") else str(filters.work_shift)
        shift_label = SHIFT_LABELS.get(shift_value, shift_value)
        max_guests = filters.max_guests if filters.max_guests is not None else "Không giới hạn"
        max_amount = filters.max_invoice_amount if filters.max_invoice_amount is not None else "Không giới hạn"
        exported_at = datetime.now(VIETNAM_TIMEZONE).strftime("%d/%m/%Y %H:%M")

        rows: list[list[object]] = [
            ["BÁO CÁO TÀI CHÍNH"],
            ["Thời điểm xuất", exported_at],
            ["Từ ngày", str(filters.start_date)],
            ["Đến ngày", str(filters.end_date)],
            ["Ca làm", shift_label],
            ["Số khách ước tính (tối thiểu / tối đa)", f"{filters.min_guests} / {max_guests}"],
            ["Giá hóa đơn (tối thiểu / tối đa)", f"{filters.min_invoice_amount} / {max_amount}"],
            ["Nguồn dữ liệu", getattr(report, "data_source", "billing")],
            [],
            ["TỔNG HỢP"],
            ["Doanh thu", report.revenue],
            ["Chi phí", report.cost if report.cost is not None else "Chưa có dữ liệu"],
            ["Lợi nhuận", report.profit if report.profit is not None else "Chưa có dữ liệu"],
            ["Tổng hóa đơn", report.total_invoices],
            ["Món bán chạy nhất", report.best_selling_item or "Chưa có dữ liệu"],
            [],
            ["CHI TIẾT HÓA ĐƠN"],
            [
                "Mã HĐ",
                "Thời gian thanh toán",
                "Ca làm",
                "Số khách ước tính",
                "Món đã gọi",
                "Doanh thu",
                "Chi phí",
                "Lợi nhuận",
            ],
        ]

        for inv in report.invoices:
            inv_shift_val = inv.work_shift.value if hasattr(inv.work_shift, "value") else str(inv.work_shift)
            inv_shift = SHIFT_LABELS.get(inv_shift_val, inv_shift_val)
            paid_at_str = inv.paid_at.astimezone(VIETNAM_TIMEZONE).strftime("%d/%m/%Y %H:%M")
            items_str = ", ".join(f"{line.quantity}x {line.item.name}" for line in inv.lines) or "—"
            rows.append([
                f"#{inv.id}",
                paid_at_str,
                inv_shift,
                inv.guest_count,
                items_str,
                inv.revenue,
                inv.cost if inv.cost is not None else "Chưa có dữ liệu",
                inv.profit if inv.profit is not None else "Chưa có dữ liệu",
            ])

        content_types = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            "</Types>"
        )
        rels = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
            'Target="xl/workbook.xml"/>'
            "</Relationships>"
        )
        workbook = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            '<sheets><sheet name="BaoCaoTaiChinh" sheetId="1" r:id="rId1"/></sheets>'
            "</workbook>"
        )
        workbook_rels = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
            'Target="worksheets/sheet1.xml"/>'
            "</Relationships>"
        )

        buffer = BytesIO()
        with ZipFile(buffer, "w", compression=ZIP_DEFLATED) as zf:
            zf.writestr("[Content_Types].xml", content_types)
            zf.writestr("_rels/.rels", rels)
            zf.writestr("xl/workbook.xml", workbook)
            zf.writestr("xl/_rels/workbook.xml.rels", workbook_rels)
            zf.writestr("xl/worksheets/sheet1.xml", _build_sheet_xml(rows))
        return buffer.getvalue()
