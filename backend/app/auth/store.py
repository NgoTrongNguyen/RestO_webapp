from contextlib import contextmanager
from uuid import UUID

from fastapi import HTTPException, Request
from psycopg.rows import dict_row

from ..database import connect
from .security import SESSION_COOKIE, cookie_token, token_hash

STAFF_ROLES = frozenset({"waiter", "cashier", "inventory_manager"})
ORDER_SUPERVISION = {"orders:write", "orders:manage", "orders:approve_cancel"}
MENU_MANAGEMENT = {"menu:write", "menu:status", "menu:read"}
STAFF_READ = {"staff:read"}
PERMISSIONS = {
    "admin": {"accounts:manage", "staff:manage", "audit:read", "finance:read"} | STAFF_READ | MENU_MANAGEMENT | ORDER_SUPERVISION,
    "manager": {"staff:manage", "finance:read"} | STAFF_READ | MENU_MANAGEMENT | ORDER_SUPERVISION,
    "waiter": {"orders:write", "menu:read"} | STAFF_READ,
    "cashier": {"billing:write", "menu:read"} | STAFF_READ,
    "inventory_manager": {"inventory:write", "menu:read", "menu:status"} | STAFF_READ,
    "customer": {"menu:read"},
}
ACCOUNT_FIELDS = "id, username, email, roles, status, created_at"


@contextmanager
def auth_connection():
    with connect() as connection:
        connection.row_factory = dict_row
        yield connection


def permissions(roles: list[str]) -> list[str]:
    return sorted({permission for role in roles for permission in PERMISSIONS[role]})


def audit(connection, action: str, actor=None, subject=None, outcome="success") -> None:
    connection.execute(
        "INSERT INTO account_audit_log (actor_id, subject_id, action, outcome) VALUES (%s,%s,%s,%s)",
        (actor, subject, action, outcome),
    )


def rate_allowed(connection, scope: str, identity: str, limit: int) -> bool:
    row = connection.execute(
        """
        INSERT INTO auth_rate_limits (scope, identity_hash, bucket)
        VALUES (%s, %s, floor(extract(epoch FROM now()) / 300)::bigint)
        ON CONFLICT (scope, identity_hash) DO UPDATE SET
          attempts = CASE WHEN auth_rate_limits.bucket = EXCLUDED.bucket
                          THEN auth_rate_limits.attempts + 1 ELSE 1 END,
          bucket = EXCLUDED.bucket
        RETURNING attempts
        """,
        (scope, token_hash(identity)),
    ).fetchone()
    return row["attempts"] <= limit


def current_account(request: Request):
    token = cookie_token(request, SESSION_COOKIE)
    if not token:
        raise HTTPException(401, "Bạn cần đăng nhập.")
    with auth_connection() as connection:
        account = connection.execute(
            """
            SELECT a.id, a.username, a.email, a.roles, a.status, a.created_at, s.id AS session_id
            FROM auth_sessions s JOIN user_accounts a ON a.id = s.account_id
            WHERE s.token_hash = %s AND s.expires_at > now() AND a.status = 'active'
            """,
            (token_hash(token),),
        ).fetchone()
    if account is None:
        raise HTTPException(401, "Phiên đăng nhập đã hết hạn.")
    return account | {"permissions": permissions(account["roles"])}


def require_permission(permission: str):
    def authorized(request: Request):
        account = current_account(request)
        if permission not in account["permissions"]:
            raise HTTPException(403, "Bạn không có quyền thực hiện thao tác này.")
        return account

    return authorized


def revoke_credentials(connection, account_id: UUID) -> None:
    connection.execute("DELETE FROM auth_sessions WHERE account_id = %s", (account_id,))
    connection.execute("DELETE FROM trusted_devices WHERE account_id = %s", (account_id,))
    connection.execute(
        "UPDATE verification_challenges SET used_at = now() WHERE account_id = %s AND used_at IS NULL",
        (account_id,),
    )


def serialize_account_changes(connection) -> None:
    connection.execute("SELECT pg_advisory_xact_lock(hashtext('resto_account_changes'))")
