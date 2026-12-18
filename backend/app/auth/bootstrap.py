from getpass import getpass

from psycopg.errors import UniqueViolation
from pydantic import ValidationError

from .schemas import AccountInput
from .security import hash_secret
from .store import audit, auth_connection, serialize_account_changes


def bootstrap_admin(username: str, email: str, password: str) -> None:
    payload = AccountInput(username=username, email=email, password=password, roles=["admin"])
    with auth_connection() as connection:
        serialize_account_changes(connection)
        existing = connection.execute(
            "SELECT 1 FROM user_accounts WHERE status = 'active' AND 'admin' = ANY(roles) LIMIT 1"
        ).fetchone()
        if existing:
            raise ValueError("Đã có tài khoản Admin đang hoạt động.")
        account = connection.execute(
            "INSERT INTO user_accounts (username, email, password_hash, roles) VALUES (%s,%s,%s,%s) RETURNING id",
            (payload.username, payload.email, hash_secret(payload.password), payload.roles),
        ).fetchone()
        audit(connection, "admin_bootstrap", subject=account["id"])


def main() -> None:
    username = input("Tên đăng nhập Admin: ")
    email = input("Email Admin: ")
    password = getpass("Mật khẩu: ")
    if password != getpass("Nhập lại mật khẩu: "):
        raise SystemExit("Hai mật khẩu phải trùng nhau.")
    try:
        bootstrap_admin(username, email, password)
    except ValidationError:
        raise SystemExit("Kiểm tra tên đăng nhập, địa chỉ email và mật khẩu từ 12 đến 128 ký tự.") from None
    except UniqueViolation:
        raise SystemExit("Tên đăng nhập hoặc email đã được sử dụng.") from None
    except ValueError as error:
        raise SystemExit(str(error)) from None
    print("Đã tạo tài khoản Admin.")


if __name__ == "__main__":
    main()
