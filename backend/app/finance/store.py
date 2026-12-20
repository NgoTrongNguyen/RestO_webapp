import os
from collections import defaultdict
from contextlib import contextmanager
from datetime import date, datetime, time
from uuid import UUID

from psycopg.rows import dict_row

from ..database import connect
from .enums import WorkShift
from .placeholders import Invoice, InvoiceLine, MenuItem
from .schemas import VIETNAM_TIMEZONE, FinancialReport, ReportHistoryItem


def _max_saved_reports() -> int:
    raw = os.getenv("FINANCE_MAX_SAVED_REPORTS", "50")
    try:
        value = int(raw)
    except ValueError:
        return 50
    return max(1, value)


MAX_SAVED_REPORTS = _max_saved_reports()


@contextmanager
def finance_connection():
    with connect() as connection:
        connection.row_factory = dict_row
        yield connection


def _shift_from_paid_at(paid_at) -> WorkShift:
    hour = paid_at.astimezone(VIETNAM_TIMEZONE).hour
    if hour < 12:
        return WorkShift.MORNING
    if hour < 18:
        return WorkShift.AFTERNOON
    return WorkShift.EVENING


def daily_overview(connection, day: date) -> dict:
    start = datetime.combine(day, time.min, tzinfo=VIETNAM_TIMEZONE)
    return connection.execute(
        """
        SELECT COALESCE(sum(total), 0) AS revenue, count(*) AS total_invoices
        FROM invoices WHERE paid_at >= %s AND paid_at < %s::timestamptz + interval '24 hours'
        """,
        (start, start),
    ).fetchone()


def list_billing_invoices(connection) -> list[Invoice]:
    """Truy xuất hóa đơn đã thanh toán từ phân hệ UC5 (billing)."""
    invoice_rows = connection.execute(
        """
        SELECT
            i.id,
            i.paid_at,
            i.total AS revenue,
            COALESCE(t.seats, 1) AS guest_count
        FROM invoices i
        LEFT JOIN orders o ON o.id = i.order_id
        LEFT JOIN dining_tables t ON t.id = o.table_id
        ORDER BY i.paid_at ASC, i.id ASC
        """
    ).fetchall()

    if not invoice_rows:
        return []

    item_rows = connection.execute(
        """
        SELECT
            ii.invoice_id,
            ii.name,
            ii.quantity,
            COALESCE(MIN(m.id), ii.id) AS menu_item_id
        FROM invoice_items ii
        LEFT JOIN menu_items m ON lower(btrim(m.name)) = lower(btrim(ii.name))
        GROUP BY ii.id, ii.invoice_id, ii.name, ii.quantity
        ORDER BY ii.invoice_id ASC, ii.id ASC
        """
    ).fetchall()

    lines_by_invoice: dict[int, list[InvoiceLine]] = defaultdict(list)
    for row in item_rows:
        lines_by_invoice[row["invoice_id"]].append(
            InvoiceLine(
                item=MenuItem(id=row["menu_item_id"], name=row["name"]),
                quantity=row["quantity"],
            )
        )

    return [
        Invoice(
            id=row["id"],
            paid_at=row["paid_at"],
            work_shift=_shift_from_paid_at(row["paid_at"]),
            guest_count=max(1, int(row["guest_count"])),
            revenue=row["revenue"],
            cost=None,
            lines=lines_by_invoice.get(row["id"], []),
        )
        for row in invoice_rows
    ]


def save_report_history(
    connection,
    report: FinancialReport,
    viewed_by: UUID | None,
    max_saved: int = MAX_SAVED_REPORTS,
) -> int:
    """Lưu lịch sử một lần xem báo cáo và cắt bớt các bản ghi cũ vượt ngưỡng max_saved."""
    limit = max(1, max_saved)
    connection.execute("SELECT pg_advisory_xact_lock(hashtext('resto_finance_reports'))")
    filters = report.filters
    row = connection.execute(
        """
        INSERT INTO finance_reports (
            viewed_by, start_date, end_date, work_shift,
            min_guests, max_guests, min_invoice_amount, max_invoice_amount,
            revenue, cost, profit, total_invoices, best_selling_item, data_source
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING id
        """,
        (
            viewed_by,
            filters.start_date,
            filters.end_date,
            filters.work_shift.value,
            filters.min_guests,
            filters.max_guests,
            filters.min_invoice_amount,
            filters.max_invoice_amount,
            report.revenue,
            report.cost,
            report.profit,
            report.total_invoices,
            report.best_selling_item,
            report.data_source,
        ),
    ).fetchone()

    connection.execute(
        """
        DELETE FROM finance_reports
        WHERE id IN (
            SELECT id
            FROM finance_reports
            ORDER BY viewed_at DESC, id DESC
            OFFSET %s
        )
        """,
        (limit,),
    )
    return row["id"]


def list_report_history(connection, limit: int = 20) -> list[ReportHistoryItem]:
    rows = connection.execute(
        """
        SELECT
            r.id,
            r.viewed_by,
            u.username AS viewed_by_username,
            r.start_date,
            r.end_date,
            r.work_shift,
            r.min_guests,
            r.max_guests,
            r.min_invoice_amount,
            r.max_invoice_amount,
            r.revenue,
            r.cost,
            r.profit,
            r.total_invoices,
            r.best_selling_item,
            r.data_source,
            r.viewed_at
        FROM finance_reports r
        LEFT JOIN user_accounts u ON u.id = r.viewed_by
        ORDER BY r.viewed_at DESC, r.id DESC
        LIMIT %s
        """,
        (limit,),
    ).fetchall()
    return [ReportHistoryItem.model_validate(row) for row in rows]
