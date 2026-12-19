from contextlib import contextmanager
from datetime import date
from uuid import UUID

from fastapi import HTTPException
from psycopg.rows import dict_row

from ..auth.store import STAFF_ROLES
from ..database import connect
from .schemas import ShiftAssignInput


@contextmanager
def staff_connection():
    with connect() as connection:
        connection.row_factory = dict_row
        yield connection


def _fmt_time(value) -> str:
    return value.strftime("%H:%M")


def _fmt_date(value: date) -> str:
    return value.strftime("%d/%m/%Y")


def list_employees(connection) -> list[dict]:
    return connection.execute(
        """
        SELECT id, username, email, roles
        FROM user_accounts
        WHERE status = 'active' AND roles && %s::text[]
        ORDER BY username
        """,
        (sorted(STAFF_ROLES),),
    ).fetchall()


def list_shifts(connection, start_date: date, end_date: date, actor: dict) -> list[dict]:
    can_manage = "staff:manage" in actor["permissions"]
    if can_manage:
        return connection.execute(
            """
            SELECT s.id, s.account_id, a.username, a.roles, s.work_date,
                   s.start_time, s.end_time, s.status, s.created_at
            FROM shift_assignments s
            JOIN user_accounts a ON a.id = s.account_id
            WHERE s.work_date BETWEEN %s AND %s AND s.status = 'scheduled'
            ORDER BY s.work_date, s.start_time, a.username
            """,
            (start_date, end_date),
        ).fetchall()
    return connection.execute(
        """
        SELECT s.id, s.account_id, a.username, a.roles, s.work_date,
               s.start_time, s.end_time, s.status, s.created_at
        FROM shift_assignments s
        JOIN user_accounts a ON a.id = s.account_id
        WHERE s.work_date BETWEEN %s AND %s AND s.status = 'scheduled' AND s.account_id = %s
        ORDER BY s.work_date, s.start_time
        """,
        (start_date, end_date, actor["id"]),
    ).fetchall()


def assign_shifts(connection, payload: ShiftAssignInput, actor: dict) -> tuple[list[dict], list[tuple[str, str, str]]]:
    connection.execute("SELECT pg_advisory_xact_lock(hashtext('resto_staff_shifts'))")

    employees = connection.execute(
        """
        SELECT id, username, email, roles
        FROM user_accounts
        WHERE id = ANY(%s::uuid[]) AND status = 'active' AND roles && %s::text[]
        ORDER BY username
        FOR SHARE
        """,
        (payload.account_ids, sorted(STAFF_ROLES)),
    ).fetchall()

    found_ids = {row["id"] for row in employees}
    if len(found_ids) != len(payload.account_ids):
        raise HTTPException(
            400,
            "Phân công không thành công: Có nhân viên không tồn tại, không hoạt động hoặc không thuộc vai trò nhân viên.",
        )

    for employee in employees:
        conflict = connection.execute(
            """
            SELECT start_time, end_time
            FROM shift_assignments
            WHERE account_id = %s
              AND work_date = %s
              AND status = 'scheduled'
              AND start_time < %s
              AND end_time > %s
            ORDER BY start_time
            LIMIT 1
            """,
            (employee["id"], payload.work_date, payload.end_time, payload.start_time),
        ).fetchone()
        if conflict is not None:
            raise HTTPException(
                409,
                (
                    f"Phân công không thành công: Nhân viên {employee['username']} "
                    f"đã có ca làm trùng giờ ({_fmt_time(conflict['start_time'])}–{_fmt_time(conflict['end_time'])})."
                ),
            )

    created_shifts: list[dict] = []
    emails: list[tuple[str, str, str]] = []
    date_label = _fmt_date(payload.work_date)
    start_label = _fmt_time(payload.start_time)
    end_label = _fmt_time(payload.end_time)

    for employee in employees:
        row = connection.execute(
            """
            INSERT INTO shift_assignments (account_id, work_date, start_time, end_time, created_by)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING id, account_id, work_date, start_time, end_time, status, created_at
            """,
            (employee["id"], payload.work_date, payload.start_time, payload.end_time, actor["id"]),
        ).fetchone()
        created_shifts.append(
            row | {"username": employee["username"], "roles": employee["roles"]}
        )

        title = f"Lịch ca ngày {date_label}"
        message = f"Bạn được phân công ca làm từ {start_label} đến {end_label} ngày {date_label}."
        connection.execute(
            """
            INSERT INTO staff_notifications (account_id, shift_id, title, message)
            VALUES (%s, %s, %s, %s)
            """,
            (employee["id"], row["id"], title, message),
        )
        emails.append(
            (
                employee["email"],
                f"RestO - {title}",
                f"Xin chào {employee['username']},\n\n{message}\n\nNgười phân công: {actor['username']}",
            )
        )

    return created_shifts, emails


def cancel_shift(connection, shift_id: UUID) -> None:
    row = connection.execute(
        """
        UPDATE shift_assignments
        SET status = 'cancelled'
        WHERE id = %s AND status = 'scheduled'
        RETURNING id
        """,
        (shift_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(404, "Không tìm thấy ca làm đang hiệu lực.")


def list_notifications(connection, actor: dict) -> list[dict]:
    can_manage = "staff:manage" in actor["permissions"]
    if can_manage:
        return connection.execute(
            """
            SELECT n.id, n.account_id, a.username, n.shift_id, n.title,
                   n.message, n.is_read, n.created_at
            FROM staff_notifications n
            JOIN user_accounts a ON a.id = n.account_id
            ORDER BY n.created_at DESC
            LIMIT 100
            """
        ).fetchall()
    return connection.execute(
        """
        SELECT n.id, n.account_id, a.username, n.shift_id, n.title,
               n.message, n.is_read, n.created_at
        FROM staff_notifications n
        JOIN user_accounts a ON a.id = n.account_id
        WHERE n.account_id = %s
        ORDER BY n.created_at DESC
        LIMIT 100
        """,
        (actor["id"],),
    ).fetchall()


def mark_notification_read(connection, notification_id: UUID, actor: dict) -> dict:
    row = connection.execute(
        """
        UPDATE staff_notifications n
        SET is_read = true
        FROM user_accounts a
        WHERE n.id = %s AND n.account_id = %s AND a.id = n.account_id
        RETURNING n.id, n.account_id, a.username, n.shift_id, n.title,
                  n.message, n.is_read, n.created_at
        """,
        (notification_id, actor["id"]),
    ).fetchone()
    if row is None:
        raise HTTPException(404, "Không tìm thấy thông báo.")
    return row
