import os
from contextlib import contextmanager
from uuid import UUID

from psycopg.rows import dict_row

from ..database import connect
from .schemas import ReportHistoryItem, SampleFinancialReport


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


def save_report_history(
    connection,
    report: SampleFinancialReport,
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
