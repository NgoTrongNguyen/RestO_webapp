from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

Role = Literal["admin", "manager", "waiter", "cashier", "inventory_manager", "customer"]
Username = Annotated[str, StringConstraints(
    strip_whitespace=True, to_lower=True, min_length=3, max_length=64,
    pattern=r"^[a-zA-Z0-9_.-]+$",
)]
Email = Annotated[str, StringConstraints(
    strip_whitespace=True, to_lower=True, max_length=254,
    pattern=r"^[a-zA-Z0-9.!#$%&'*+/=?^_{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$",
)]
NewPassword = Annotated[str, Field(min_length=12, max_length=128)]
Code = Annotated[str, StringConstraints(
    strip_whitespace=True, to_upper=True, pattern=r"^[a-fA-F0-9]{10}$",
)]


class LoginInput(BaseModel):
    username: Username
    password: Annotated[str, Field(min_length=1, max_length=128)]


class LoginResult(BaseModel):
    status: Literal["authenticated", "verification_required"]
    challenge_id: UUID | None = None


class VerificationInput(BaseModel):
    challenge_id: UUID
    code: Code


class ResetRequest(BaseModel):
    email: Email


class ResetInput(VerificationInput):
    password: NewPassword


class RolesInput(BaseModel):
    roles: list[Role] = Field(min_length=1, max_length=6)


class AccountInput(RolesInput):
    username: Username
    email: Email
    password: NewPassword


class StatusInput(BaseModel):
    status: Literal["active", "locked"]


class AccountView(BaseModel):
    id: UUID
    username: str
    email: str
    roles: list[Role]
    status: Literal["active", "locked"]
    created_at: datetime


class CurrentAccount(AccountView):
    permissions: list[str]


class SessionView(BaseModel):
    id: UUID
    user_agent: str
    created_at: datetime
    expires_at: datetime
    current: bool


class AuditEntry(BaseModel):
    id: int
    actor: str | None
    subject: str | None
    action: str
    outcome: Literal["success", "failure"]
    created_at: datetime
