from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from psycopg.errors import UniqueViolation

from ..auth.schemas import AccountInput, AccountView, AuditEntry, RolesInput, StatusInput
from ..auth.security import hash_secret, protect_browser_request
from ..auth.store import (
    ACCOUNT_FIELDS, STAFF_ROLES, audit, auth_connection, require_permission,
    revoke_credentials, serialize_account_changes,
)

router = APIRouter(
    prefix="/accounts", tags=["accounts"], dependencies=[Depends(protect_browser_request)],
)
manage_staff = require_permission("staff:manage")
manage_accounts = require_permission("accounts:manage")


def _is_admin(actor) -> bool:
    return "admin" in actor["roles"]


def _lock_actor(connection, actor, admin_required=False):
    serialize_account_changes(connection)
    current = connection.execute(
        """
        SELECT a.id, a.roles FROM user_accounts a JOIN auth_sessions s ON s.account_id = a.id
        WHERE a.id = %s AND a.status = 'active' AND s.id = %s AND s.expires_at > now()
        FOR UPDATE OF a
        """,
        (actor["id"], actor["session_id"]),
    ).fetchone()
    if current is None:
        raise HTTPException(401, "Phiên đăng nhập đã hết hạn.")
    allowed = {"admin"} if admin_required else {"admin", "manager"}
    if not allowed.intersection(current["roles"]):
        raise HTTPException(403, "Bạn không có quyền thực hiện thao tác này.")
    return current


def _target(connection, account_id, actor):
    target = connection.execute(
        f"SELECT {ACCOUNT_FIELDS} FROM user_accounts WHERE id = %s AND status <> 'deleted' FOR UPDATE",
        (account_id,),
    ).fetchone()
    if target is None:
        raise HTTPException(404, "Không tìm thấy tài khoản.")
    if not _is_admin(actor) and not set(target["roles"]).issubset(STAFF_ROLES):
        raise HTTPException(403, "Bạn chỉ có thể quản lý tài khoản nhân viên.")
    return target


def _ensure_admin_remains(connection, target) -> None:
    if target["status"] != "active" or "admin" not in target["roles"]:
        return
    other_admin = connection.execute(
        "SELECT 1 FROM user_accounts WHERE id <> %s AND status = 'active' AND 'admin' = ANY(roles) LIMIT 1",
        (target["id"],),
    ).fetchone()
    if not other_admin:
        raise HTTPException(409, "Hệ thống phải giữ ít nhất một Admin đang hoạt động.")


@router.get("", response_model=list[AccountView])
def list_accounts(actor=Depends(manage_staff)):
    with auth_connection() as connection:
        return connection.execute(
            f"""
            SELECT {ACCOUNT_FIELDS} FROM user_accounts WHERE status <> 'deleted'
            AND (%s OR roles <@ %s::text[]) ORDER BY username
            """,
            (_is_admin(actor), sorted(STAFF_ROLES)),
        ).fetchall()


@router.get("/audit", response_model=list[AuditEntry])
def list_audit(limit: int = Query(50, ge=1, le=100), _actor=Depends(require_permission("audit:read"))):
    with auth_connection() as connection:
        return connection.execute(
            """
            SELECT l.id, actor.username AS actor, subject.username AS subject,
                   l.action, l.outcome, l.created_at
            FROM account_audit_log l
            LEFT JOIN user_accounts actor ON actor.id = l.actor_id
            LEFT JOIN user_accounts subject ON subject.id = l.subject_id
            ORDER BY l.id DESC LIMIT %s
            """,
            (limit,),
        ).fetchall()


@router.post("", response_model=AccountView, status_code=201)
def create_account(payload: AccountInput, actor=Depends(manage_staff)):
    try:
        with auth_connection() as connection:
            actor = _lock_actor(connection, actor)
            roles = sorted(set(payload.roles))
            if not _is_admin(actor) and not set(roles).issubset(STAFF_ROLES):
                raise HTTPException(403, "Bạn chỉ có thể cấp vai trò nhân viên.")
            account = connection.execute(
                f"""
                INSERT INTO user_accounts (username, email, password_hash, roles)
                VALUES (%s, %s, %s, %s) RETURNING {ACCOUNT_FIELDS}
                """,
                (payload.username, payload.email, hash_secret(payload.password), roles),
            ).fetchone()
            audit(connection, "account_create", actor["id"], account["id"])
            return account
    except UniqueViolation:
        raise HTTPException(409, "Tên đăng nhập hoặc email đã được sử dụng.") from None


@router.patch("/{account_id}/status", response_model=AccountView)
def set_status(account_id: UUID, payload: StatusInput, actor=Depends(manage_staff)):
    with auth_connection() as connection:
        actor = _lock_actor(connection, actor)
        target = _target(connection, account_id, actor)
        if target["status"] == payload.status:
            return target
        if payload.status == "locked":
            _ensure_admin_remains(connection, target)
            revoke_credentials(connection, account_id)
        connection.execute("UPDATE user_accounts SET status = %s WHERE id = %s", (payload.status, account_id))
        audit(connection, "account_" + payload.status, actor["id"], account_id)
        return target | {"status": payload.status}


@router.put("/{account_id}/roles", response_model=AccountView)
def set_roles(account_id: UUID, payload: RolesInput, actor=Depends(manage_accounts)):
    with auth_connection() as connection:
        actor = _lock_actor(connection, actor, admin_required=True)
        target = _target(connection, account_id, actor)
        roles = sorted(set(payload.roles))
        if set(roles) == set(target["roles"]):
            return target
        if "admin" not in roles:
            _ensure_admin_remains(connection, target)
        connection.execute("UPDATE user_accounts SET roles = %s WHERE id = %s", (roles, account_id))
        revoke_credentials(connection, account_id)
        audit(connection, "roles_update", actor["id"], account_id)
        return target | {"roles": roles}


@router.delete("/{account_id}", status_code=204)
def delete_account(account_id: UUID, actor=Depends(manage_accounts)):
    with auth_connection() as connection:
        actor = _lock_actor(connection, actor, admin_required=True)
        target = _target(connection, account_id, actor)
        _ensure_admin_remains(connection, target)
        connection.execute("UPDATE user_accounts SET status = 'deleted' WHERE id = %s", (account_id,))
        revoke_credentials(connection, account_id)
        audit(connection, "account_delete", actor["id"], account_id)
