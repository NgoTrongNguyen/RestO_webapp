from datetime import date
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query

from ..auth.security import protect_browser_request, send_email
from ..auth.store import require_permission
from ..staff import store
from ..staff.schemas import (
    EmployeeView, NotificationView, ShiftAssignInput, ShiftAssignResult, ShiftView,
)

router = APIRouter(prefix="/staff", tags=["staff"], dependencies=[Depends(protect_browser_request)])
read_staff = require_permission("staff:read")
manage_staff = require_permission("staff:manage")


@router.get("/employees", response_model=list[EmployeeView], summary="Danh sách nhân viên")
def get_employees(_actor=Depends(manage_staff)):
    with store.staff_connection() as connection:
        return store.list_employees(connection)


@router.get("/shifts", response_model=list[ShiftView], summary="Xem lịch phân công theo ngày hoặc khoảng ngày")
def get_shifts(
    work_date: date | None = Query(None, alias="date"),
    start_date: date | None = Query(None),
    end_date: date | None = Query(None),
    actor=Depends(read_staff),
):
    if start_date is not None or end_date is not None:
        if start_date is None or end_date is None:
            raise HTTPException(422, "Vui lòng truyền đủ start_date và end_date.")
        if end_date < start_date:
            raise HTTPException(422, "Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.")
        if (end_date - start_date).days > 62:
            raise HTTPException(422, "Khoảng thời gian tra cứu tối đa 62 ngày.")
        range_start, range_end = start_date, end_date
    elif work_date is not None:
        range_start = range_end = work_date
    else:
        raise HTTPException(422, "Vui lòng chọn ngày hoặc khoảng ngày cần xem.")

    with store.staff_connection() as connection:
        return store.list_shifts(connection, range_start, range_end, actor)


@router.post("/shifts", response_model=ShiftAssignResult, status_code=201, summary="Phân công ca làm")
def create_shifts(payload: ShiftAssignInput, background: BackgroundTasks, actor=Depends(manage_staff)):
    with store.staff_connection() as connection:
        shifts, emails = store.assign_shifts(connection, payload, actor)
    for address, subject, body in emails:
        background.add_task(send_email, address, subject, body)
    return {"message": "Phân công thành công", "shifts": shifts}


@router.delete("/shifts/{shift_id}", status_code=204, summary="Hủy ca làm")
def delete_shift(shift_id: UUID, _actor=Depends(manage_staff)):
    with store.staff_connection() as connection:
        store.cancel_shift(connection, shift_id)


@router.get("/notifications", response_model=list[NotificationView], summary="Danh sách thông báo phân ca")
def get_notifications(actor=Depends(read_staff)):
    with store.staff_connection() as connection:
        return store.list_notifications(connection, actor)


@router.patch(
    "/notifications/{notification_id}/read",
    response_model=NotificationView,
    summary="Đánh dấu đã đọc thông báo",
)
def read_notification(notification_id: UUID, actor=Depends(read_staff)):
    with store.staff_connection() as connection:
        return store.mark_notification_read(connection, notification_id, actor)
