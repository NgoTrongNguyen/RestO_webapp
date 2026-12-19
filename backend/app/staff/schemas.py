from datetime import date, datetime, time
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator


class EmployeeView(BaseModel):
    id: UUID
    username: str
    email: str
    roles: list[str]


class ShiftAssignInput(BaseModel):
    work_date: date
    start_time: time
    end_time: time
    account_ids: list[UUID] = Field(min_length=1, max_length=50)

    @field_validator("account_ids")
    @classmethod
    def deduplicate_accounts(cls, value: list[UUID]) -> list[UUID]:
        return list(dict.fromkeys(value))

    @model_validator(mode="after")
    def validate_time_range(self):
        if self.start_time.tzinfo is not None or self.end_time.tzinfo is not None:
            raise ValueError("Giờ ca làm phải là giờ địa phương.")
        if self.end_time <= self.start_time:
            raise ValueError("Giờ kết thúc phải sau giờ bắt đầu.")
        return self


class ShiftView(BaseModel):
    id: UUID
    account_id: UUID
    username: str
    roles: list[str]
    work_date: date
    start_time: time
    end_time: time
    status: str
    created_at: datetime


class ShiftAssignResult(BaseModel):
    message: str
    shifts: list[ShiftView]


class NotificationView(BaseModel):
    id: UUID
    account_id: UUID
    username: str
    shift_id: UUID | None
    title: str
    message: str
    is_read: bool
    created_at: datetime
