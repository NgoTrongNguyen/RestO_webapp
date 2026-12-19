import hashlib
import hmac
import logging
import os
import secrets
import smtplib
import ssl
from email.message import EmailMessage
from functools import lru_cache

from fastapi import HTTPException, Request, Response

SESSION_COOKIE = "resto_session"
DEVICE_COOKIE = "resto_device"
SECURE_COOKIES = os.getenv("VERCEL") == "1" or os.getenv("AUTH_COOKIE_SECURE", "false").lower() == "true"
logger = logging.getLogger(__name__)


def _derive(value: str, salt: bytes) -> bytes:
    return hashlib.scrypt(value.encode(), salt=salt, n=2**15, r=8, p=3, maxmem=64 * 1024**2)


def hash_secret(value: str) -> str:
    salt = secrets.token_bytes(16)
    return f"scrypt${salt.hex()}${_derive(value, salt).hex()}"


@lru_cache(maxsize=1)
def dummy_hash() -> str:
    return hash_secret(secrets.token_hex(32))


def verify_secret(value: str, stored: str) -> bool:
    _, salt, digest = stored.split("$")
    return hmac.compare_digest(_derive(value, bytes.fromhex(salt)), bytes.fromhex(digest))


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def cookie_token(request: Request, name: str) -> str:
    value = request.cookies.get(name, "")
    return value if len(value) == 43 and value.isascii() else ""


def set_auth_cookie(response: Response, name: str, token: str, max_age: int) -> None:
    response.set_cookie(
        name, token, max_age=max_age, httponly=True, secure=SECURE_COOKIES, samesite="strict",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(
        SESSION_COOKIE, httponly=True, secure=SECURE_COOKIES, samesite="strict",
    )


def protect_browser_request(request: Request) -> None:
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    origin = request.headers.get("origin")
    scheme = "https" if os.getenv("VERCEL") == "1" else request.url.scheme
    if origin and origin != f"{scheme}://{request.url.netloc}":
        raise HTTPException(403, "Yêu cầu đến từ một địa chỉ khác.")
    if request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(403, "Yêu cầu đến từ một địa chỉ khác.")


def send_email(address: str, subject: str, body: str) -> None:
    message = EmailMessage()
    message["From"] = os.getenv("SMTP_FROM", "resto@resto.local")
    message["To"] = address
    message["Subject"] = subject
    message.set_content(body)
    try:
        with smtplib.SMTP(os.getenv("SMTP_HOST", "mail"), int(os.getenv("SMTP_PORT", "1025")),
                          timeout=5) as smtp:
            if os.getenv("SMTP_STARTTLS", "false").lower() == "true":
                smtp.starttls(context=ssl.create_default_context())
            username = os.getenv("SMTP_USER")
            if username:
                smtp.login(username, os.environ["SMTP_PASSWORD"])
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException, KeyError, ValueError):
        logger.error("Could not deliver a RestO email message")


def deliver_code(address: str, code: str, purpose: str) -> None:
    reason = "đăng nhập trên thiết bị mới" if purpose == "login" else "đặt lại mật khẩu"
    send_email(
        address,
        "RestO - Mã xác minh",
        f"Mã {reason} của bạn: {code}\nMã hết hạn sau 10 phút.",
    )
