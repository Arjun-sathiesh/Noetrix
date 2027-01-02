"""Authentication, CSRF, ownership, quotas and leases shared by every API route."""
import logging
import json
import asyncio
import hashlib
import re
import secrets
import time
import threading
from contextvars import ContextVar
from http.cookies import SimpleCookie

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse

from app.core.auth import get_user_by_token
from app.core.config import get_settings
from app.core.db import get_conn, get_run_record, init_db

cancel_job = ContextVar("cancel_job", default=None)


def limit(key, maximum, seconds):
    now = time.time()
    key = hashlib.sha256(key.encode()).hexdigest()
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute("DELETE FROM security_limits WHERE expires < ?", (now,))
        row = conn.execute("SELECT count FROM security_limits WHERE key = ?", (key,)).fetchone()
        if row and row["count"] >= maximum:
            return False
        conn.execute("""INSERT INTO security_limits VALUES (?, 1, ?)
            ON CONFLICT(key) DO UPDATE SET count = count + 1""", (key, now + seconds))
    return True


def lease(key, user):
    settings = get_settings()
    now = time.time()
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute("DELETE FROM job_leases WHERE expires < ?", (now,))
        jobs = conn.execute("SELECT * FROM job_leases").fetchall()
        if len(jobs) >= settings.max_jobs or any(r["key"] == key or r["user_id"] == user for r in jobs):
            return False
        conn.execute("INSERT INTO job_leases VALUES (?, ?, ?)",
                     (key, user, now + settings.job_timeout_seconds + 60))
    return True


class SecurityMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        settings = get_settings()
        headers = Headers(scope=scope)
        path, method = scope["path"], scope["method"]
        async def reject(code, detail):
            return await JSONResponse({"detail": detail}, status_code=code)(scope, receive, secure_send)

        async def secure_send(message):
            if message["type"] == "http.response.start":
                status = message["status"]
                if path.startswith("/auth/") or status in (401, 403, 429) or method == "DELETE":
                    # No tokens, query strings, dataset content or email addresses in logs.
                    logging.getLogger("noetrix.security").warning(json.dumps({
                        "event": "http_security", "method": method,
                        "route": "auth" if path.startswith("/auth/") else "dataset" if path.startswith("/runs") else "other",
                        "status": status,
                    }))
                h = MutableHeaders(scope=message)
                h["X-Content-Type-Options"] = "nosniff"
                h["X-Frame-Options"] = "DENY"
                h["Referrer-Policy"] = "no-referrer"
                h["Cache-Control"] = "no-store"
                h["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'; sandbox"
                if settings.production:
                    h["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
            await send(message)

        host = headers.get("host", "").split(":")[0]
        if host not in [item.strip() for item in settings.allowed_hosts.split(",")]:
            return await reject(400, "Invalid host.")
        if settings.production and scope["scheme"] != "https":
            return await reject(400, "HTTPS is required.")
        if method == "OPTIONS":
            return await self.app(scope, receive, secure_send)
        origin = headers.get("origin")
        if method not in ("GET", "HEAD") and (
            (origin and origin not in settings.cors_origin_list)
            or headers.get("sec-fetch-site") == "cross-site"
        ):
            return await reject(403, "Request origin is not allowed.")
        # Require a custom header for state changes, including login CSRF.
        if method not in ("GET", "HEAD") and headers.get("x-noetrix-request") != "1":
            return await reject(403, "Missing request protection header.")

        init_db()
        ip = scope.get("client", ("unknown", 0))[0]
        if not limit("ip:" + ip, settings.requests_per_minute, 60):
            return await reject(429, "Too many requests. Try again later.")
        if path.startswith("/auth/") and method == "POST":
            if not limit("auth:" + ip, settings.auth_attempts_per_minute, 60):
                return await reject(429, "Too many authentication attempts.")

        cookie = SimpleCookie()
        try:
            cookie.load(headers.get("cookie", ""))
        except Exception:
            return await reject(401, "Not authenticated.")
        auth = headers.get("authorization", "")
        if auth and not auth.lower().startswith("bearer "):
            return await reject(401, "Not authenticated.")
        # Explicit invalid credentials must never fall back to a guest or cookie.
        token = auth[7:] if auth.lower().startswith("bearer ") else (
            cookie["noetrix_session"].value if "noetrix_session" in cookie else None)
        user = await asyncio.to_thread(get_user_by_token, token)
        if auth and not user:
            return await reject(401, "Not authenticated.")
        scope.setdefault("state", {})["user"] = user
        scope["state"]["session_token"] = token
        if token and user and not auth:
            scope["headers"] = [*scope["headers"], (b"authorization", ("Bearer " + token).encode())]
        if path.startswith("/runs"):
            if not user:
                return await reject(401, "Sign in to access datasets.")
            match = re.match(r"^/runs/([^/]+)", path)
            if match:
                run_id = match[1]
                if not re.fullmatch(r"[a-f0-9]{12}", run_id):
                    return await reject(404, "Dataset not found.")
                record = await asyncio.to_thread(get_run_record, run_id)
                if not record or record["user_id"] != user["id"]:
                    return await reject(404, "Dataset not found.")
            else:
                run_id = "upload-" + secrets.token_hex(12)
        else:
            run_id = None

        event = threading.Event()
        context_token = cancel_job.set(event)
        leased = False
        heartbeat = None
        try:
            if run_id and method not in ("GET", "HEAD"):
                if not limit("jobs:" + user["id"], settings.jobs_per_hour, 3600):
                    return await reject(429, "Hourly processing limit reached.")
                leased = await asyncio.to_thread(lease, run_id, user["id"])
                if not leased:
                    return await reject(409, "A processing job is already running. Try again later.")
                async def renew():
                    while True:
                        await asyncio.sleep(20)
                        with get_conn() as conn:
                            conn.execute("UPDATE job_leases SET expires = ? WHERE key = ?",
                                         (time.time() + settings.job_timeout_seconds + 60, run_id))
                heartbeat = asyncio.create_task(renew())
            # Bound streamed bodies before multipart or JSON parsers consume them.
            cap = (settings.max_upload_mb + 1) * 1024 * 1024 if path == "/runs" else 256_000
            try:
                length = int(headers.get("content-length", "0"))
            except ValueError:
                return await reject(400, "Invalid content length.")
            if length < 0 or length > cap:
                return await reject(413, "Request is too large.")
            size = 0
            async def bounded_receive():
                nonlocal size
                message = await receive()
                if message["type"] == "http.disconnect":
                    event.set()
                if message["type"] == "http.request":
                    size += len(message.get("body", b""))
                    if size > cap:
                        from starlette.exceptions import HTTPException
                        raise HTTPException(413, "Request is too large.")
                return message
            await self.app(scope, bounded_receive, secure_send)
        finally:
            event.set()
            cancel_job.reset(context_token)
            if heartbeat:
                heartbeat.cancel()
                try:
                    await heartbeat
                except asyncio.CancelledError:
                    pass
            if leased:
                with get_conn() as conn:
                    conn.execute("DELETE FROM job_leases WHERE key = ?", (run_id,))
