"""Authentication, sessions, CSRF, signed URLs, rate limiting and audit logging."""
from __future__ import annotations

import hashlib
import hmac
import secrets
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .models import AuditLog, User

_ph = PasswordHasher(time_cost=2, memory_cost=32768, parallelism=1)
SESSION_COOKIE = "ps_session"
CSRF_COOKIE = "ps_csrf"
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


def hash_password(pw: str) -> str:
    return _ph.hash(pw)


def verify_password(pw: str, h: str) -> bool:
    try:
        return _ph.verify(h, pw)
    except (VerifyMismatchError, InvalidHashError):
        return False


def create_token(user: User) -> str:
    s = get_settings()
    now = datetime.now(timezone.utc)
    payload = {"sub": user.id, "ver": user.token_version, "iat": now, "exp": now + timedelta(minutes=s.access_token_minutes),
               "role": user.role}
    return jwt.encode(payload, s.secret_key, algorithm="HS256")


def set_session(resp: Response, token: str) -> str:
    s = get_settings()
    csrf = secrets.token_urlsafe(24)
    common = {"secure": s.cookie_secure, "samesite": "lax", "domain": s.cookie_domain, "path": "/"}
    resp.set_cookie(SESSION_COOKIE, token, httponly=True, max_age=s.access_token_minutes * 60, **common)
    resp.set_cookie(CSRF_COOKIE, csrf, httponly=False, max_age=s.access_token_minutes * 60, **common)
    return csrf


def clear_session(resp: Response) -> None:
    s = get_settings()
    for c in (SESSION_COOKIE, CSRF_COOKIE):
        resp.delete_cookie(c, path="/", domain=s.cookie_domain)


def _decode(token: str) -> dict | None:
    try:
        return jwt.decode(token, get_settings().secret_key, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None


def current_user_optional(request: Request, db: Session = Depends(get_db)) -> User | None:
    token = None
    via_cookie = False
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        token = auth[7:].strip()
    elif request.cookies.get(SESSION_COOKIE):
        token = request.cookies[SESSION_COOKIE]
        via_cookie = True
    if not token:
        return None
    payload = _decode(token)
    if not payload:
        return None
    user = db.get(User, payload.get("sub"))
    if not user or not user.is_active or user.token_version != payload.get("ver"):
        return None
    # Double-submit CSRF check for cookie-authenticated state-changing requests.
    if via_cookie and request.method in UNSAFE:
        header = request.headers.get("x-csrf-token", "")
        cookie = request.cookies.get(CSRF_COOKIE, "")
        if not header or not cookie or not hmac.compare_digest(header, cookie):
            raise HTTPException(403, "CSRF token missing or invalid. Refresh the page and try again.")
    return user


def current_user(user: User | None = Depends(current_user_optional)) -> User:
    if not user:
        raise HTTPException(401, "Your session has expired. Please sign in again.")
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(403, "Administrator access required.")
    return user


# ------------------------------------------------------------------ signed URLs
def sign(path: str, user_id: str, ttl: int = 300) -> str:
    exp = int(time.time()) + ttl
    msg = f"{path}|{user_id}|{exp}".encode()
    sig = hmac.new(get_settings().secret_key.encode(), msg, hashlib.sha256).hexdigest()[:40]
    return f"exp={exp}&sig={sig}"


def verify_signature(path: str, user_id: str, exp: int, sig: str) -> bool:
    if exp < time.time():
        return False
    msg = f"{path}|{user_id}|{exp}".encode()
    good = hmac.new(get_settings().secret_key.encode(), msg, hashlib.sha256).hexdigest()[:40]
    return hmac.compare_digest(good, sig)


# ------------------------------------------------------------------ rate limiting
class RateLimiter:
    """Sliding-window limiter, per process. In multi-instance deployments put the same
    limits at the edge or swap this for Redis (see SECURITY.md)."""

    def __init__(self):
        self.hits: dict[str, deque] = defaultdict(deque)
        self.lock = threading.Lock()

    def check(self, key: str, limit: int, window: float = 60.0) -> bool:
        now = time.monotonic()
        with self.lock:
            q = self.hits[key]
            while q and now - q[0] > window:
                q.popleft()
            if len(q) >= limit:
                return False
            q.append(now)
            return True

    def reset(self):
        with self.lock:
            self.hits.clear()


limiter = RateLimiter()


def client_ip(request: Request) -> str:
    """The caller's address. X-Forwarded-For is honoured only when the direct peer is a
    trusted proxy (by default the Next.js server on the same host); otherwise anyone could
    spoof it to dodge rate limits. The right-most untrusted hop is the real client."""
    peer = (request.client.host if request.client else "") or "unknown"
    trusted = set(get_settings().trusted_proxies)
    if peer not in trusted:
        return peer
    hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
    for h in reversed(hops):
        if h not in trusted:
            return h
    return peer


def auth_rate_limit(request: Request):
    if not limiter.check(f"auth:{client_ip(request)}", get_settings().auth_rate_limit_per_minute):
        raise HTTPException(429, "Too many attempts. Wait a minute and try again.")


def audit(db: Session, actor: str | None, action: str, target: str | None = None, request: Request | None = None, **detail):
    db.add(AuditLog(actor_id=actor, action=action, target=target, ip=client_ip(request) if request else None, detail=detail))
