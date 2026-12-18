import secrets
from uuid import UUID, uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response

from ..auth.schemas import (
    CurrentAccount, LoginInput, LoginResult, ResetInput, ResetRequest, SessionView, VerificationInput,
)
from ..auth.security import (
    DEVICE_COOKIE, SESSION_COOKIE, clear_session_cookie, cookie_token, deliver_code, dummy_hash,
    hash_secret, protect_browser_request, set_auth_cookie, token_hash, verify_secret,
)
from ..auth.store import audit, auth_connection, current_account, rate_allowed, revoke_credentials

router = APIRouter(
    prefix="/auth", tags=["auth"], dependencies=[Depends(protect_browser_request)],
)


def _device(request: Request, response: Response) -> str:
    token = cookie_token(request, DEVICE_COOKIE) or secrets.token_urlsafe(32)
    set_auth_cookie(response, DEVICE_COOKIE, token, 30 * 24 * 3600)
    return token_hash(token)


def _issue_session(connection, account_id: UUID, request: Request, response: Response) -> None:
    old_token = cookie_token(request, SESSION_COOKIE)
    if old_token:
        connection.execute("DELETE FROM auth_sessions WHERE token_hash = %s", (token_hash(old_token),))
    token = secrets.token_urlsafe(32)
    connection.execute(
        "INSERT INTO auth_sessions (account_id, token_hash, user_agent) VALUES (%s, %s, %s)",
        (account_id, token_hash(token), request.headers.get("user-agent", "")[:200]),
    )
    audit(connection, "login", account_id, account_id)
    set_auth_cookie(response, SESSION_COOKIE, token, 8 * 3600)


def _issue_challenge(connection, background, account, purpose, device_hash) -> UUID:
    challenge_id = uuid4()
    code = secrets.token_hex(5).upper()
    code_hash = hash_secret(code)
    if account is None:
        return challenge_id
    connection.execute(
        """
        UPDATE verification_challenges SET used_at = now()
        WHERE account_id = %s AND purpose = %s AND device_hash = %s AND used_at IS NULL
        """,
        (account["id"], purpose, device_hash),
    )
    connection.execute(
        """
        INSERT INTO verification_challenges (id, account_id, purpose, device_hash, code_hash)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (challenge_id, account["id"], purpose, device_hash, code_hash),
    )
    background.add_task(deliver_code, account["email"], code, purpose)
    return challenge_id


def _consume_challenge(connection, payload: VerificationInput, request: Request, purpose: str):
    token = cookie_token(request, DEVICE_COOKIE)
    if not token:
        return None
    challenge_account = connection.execute(
        "SELECT account_id FROM verification_challenges WHERE id = %s AND purpose = %s",
        (payload.challenge_id, purpose),
    ).fetchone()
    if challenge_account is None:
        return None
    # Keep the account row locked before changing any of its challenges or sessions.
    account = connection.execute(
        "SELECT id FROM user_accounts WHERE id = %s AND status = 'active' FOR UPDATE",
        (challenge_account["account_id"],),
    ).fetchone()
    if account is None:
        return None
    challenge = connection.execute(
        """
        SELECT code_hash FROM verification_challenges WHERE id = %s AND device_hash = %s
        AND used_at IS NULL AND expires_at > now() AND attempts < 5 FOR UPDATE
        """,
        (payload.challenge_id, token_hash(token)),
    ).fetchone()
    if challenge is None:
        return None
    verified = verify_secret(payload.code, challenge["code_hash"])
    if verified:
        connection.execute(
            "UPDATE verification_challenges SET used_at = now() WHERE id = %s", (payload.challenge_id,),
        )
        return account["id"]
    connection.execute(
        "UPDATE verification_challenges SET attempts = attempts + 1 WHERE id = %s",
        (payload.challenge_id,),
    )
    audit(connection, purpose + "_verification", subject=account["id"], outcome="failure")
    return None


def _client(request: Request) -> str:
    return request.client.host if request.client else "unknown"


@router.post("/login", response_model=LoginResult)
def login(payload: LoginInput, request: Request, response: Response, background: BackgroundTasks):
    with auth_connection() as connection:
        allowed = rate_allowed(connection, "login_ip", _client(request), 60)
        if allowed:
            allowed = rate_allowed(connection, "login_username", payload.username, 10)
    if not allowed:
        raise HTTPException(429, "Bạn đã thử quá nhiều lần. Hãy thử lại sau vài phút.")

    with auth_connection() as connection:
        account = connection.execute(
            "SELECT id, email, password_hash, status FROM user_accounts WHERE username = %s FOR UPDATE",
            (payload.username,),
        ).fetchone()
        valid = verify_secret(payload.password, account["password_hash"] if account else dummy_hash())
        if valid and account and account["status"] == "active":
            device_hash = _device(request, response)
            trusted = connection.execute(
                """
                SELECT 1 FROM trusted_devices WHERE account_id = %s AND device_hash = %s
                AND expires_at > now()
                """,
                (account["id"], device_hash),
            ).fetchone()
            if trusted:
                _issue_session(connection, account["id"], request, response)
                return LoginResult(status="authenticated")
            challenge_id = _issue_challenge(connection, background, account, "login", device_hash)
            return LoginResult(status="verification_required", challenge_id=challenge_id)
        audit(connection, "login", subject=account["id"] if account else None, outcome="failure")
    raise HTTPException(401, "Tên đăng nhập hoặc mật khẩu không hợp lệ.")


@router.post("/verify", status_code=204)
def verify_login(payload: VerificationInput, request: Request, response: Response):
    with auth_connection() as connection:
        account_id = _consume_challenge(connection, payload, request, "login")
        if account_id:
            device_hash = _device(request, response)
            connection.execute(
                """
                INSERT INTO trusted_devices (account_id, device_hash, expires_at)
                VALUES (%s, %s, now() + interval '30 days')
                ON CONFLICT (account_id, device_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at
                """,
                (account_id, device_hash),
            )
            _issue_session(connection, account_id, request, response)
            return
    raise HTTPException(400, "Mã xác minh không hợp lệ hoặc đã hết hạn.")


@router.post("/forgot-password", status_code=202)
def forgot_password(payload: ResetRequest, request: Request, response: Response, background: BackgroundTasks):
    device_hash = _device(request, response)
    challenge_id = uuid4()
    with auth_connection() as connection:
        allowed = rate_allowed(connection, "reset_ip", _client(request), 30)
        if allowed and rate_allowed(connection, "reset_email", payload.email, 4):
            account = connection.execute(
                "SELECT id, email FROM user_accounts WHERE email = %s AND status = 'active' FOR UPDATE",
                (payload.email,),
            ).fetchone()
            challenge_id = _issue_challenge(connection, background, account, "password_reset", device_hash)
    return {"challenge_id": challenge_id}


@router.post("/reset-password", status_code=204)
def reset_password(payload: ResetInput, request: Request, response: Response):
    with auth_connection() as connection:
        account_id = _consume_challenge(connection, payload, request, "password_reset")
        if account_id:
            connection.execute(
                "UPDATE user_accounts SET password_hash = %s WHERE id = %s",
                (hash_secret(payload.password), account_id),
            )
            revoke_credentials(connection, account_id)
            audit(connection, "password_reset", account_id, account_id)
            clear_session_cookie(response)
            return
    raise HTTPException(400, "Mã xác minh không hợp lệ hoặc đã hết hạn.")


@router.get("/me", response_model=CurrentAccount)
def me(account=Depends(current_account)):
    return account


@router.get("/sessions", response_model=list[SessionView])
def list_sessions(account=Depends(current_account)):
    with auth_connection() as connection:
        return connection.execute(
            """
            SELECT id, user_agent, created_at, expires_at, id = %s AS current
            FROM auth_sessions WHERE account_id = %s AND expires_at > now()
            ORDER BY created_at DESC
            """,
            (account["session_id"], account["id"]),
        ).fetchall()


@router.delete("/sessions/{session_id}", status_code=204)
def revoke_session(session_id: UUID, response: Response, account=Depends(current_account)):
    with auth_connection() as connection:
        removed = connection.execute(
            "DELETE FROM auth_sessions WHERE id = %s AND account_id = %s RETURNING id",
            (session_id, account["id"]),
        ).fetchone()
        if not removed:
            raise HTTPException(404, "Không tìm thấy phiên đăng nhập.")
        audit(connection, "session_revoke", account["id"], account["id"])
    if session_id == account["session_id"]:
        clear_session_cookie(response)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response):
    token = cookie_token(request, SESSION_COOKIE)
    if token:
        with auth_connection() as connection:
            removed = connection.execute(
                "DELETE FROM auth_sessions WHERE token_hash = %s RETURNING account_id",
                (token_hash(token),),
            ).fetchone()
            if removed:
                audit(connection, "logout", removed["account_id"], removed["account_id"])
    clear_session_cookie(response)
