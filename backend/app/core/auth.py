"""Secure password hashing (PBKDF2-HMAC-SHA256), sessions & Google OAuth verification."""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

import httpx

from app.core.config import get_settings
from app.core.db import get_conn, init_db

class AccountLinkRequired(ValueError):
    """A verified Google identity must prove access to the existing password account."""


_PBKDF2_ITERS = 200_000


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, _PBKDF2_ITERS)
    return f"pbkdf2_sha256${_PBKDF2_ITERS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    if not stored_hash:
        return False
    try:
        algo, iters_s, salt_hex, hash_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt, int(iters_s)
        )
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


_DUMMY_HASH = hash_password("dummy-account-password")


def _public_user(row: Any) -> dict[str, Any]:
    return {
        "id": row["id"],
        "email": row["email"],
        "name": row["name"],
        "auth_provider": row["auth_provider"],
        "avatar_url": row["avatar_url"],
        "created_at": row["created_at"],
    }


def create_user_with_password(email: str, name: str, password: str) -> dict[str, Any]:
    init_db()
    clean_email = email.strip().lower()
    clean_name = name.strip() or clean_email.split("@")[0]
    if len(clean_email) > 254 or not __import__("re").fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", clean_email):
        raise ValueError("Please enter a valid email address.")
    if not 12 <= len(password) <= 128:
        raise ValueError("Password must contain 12 to 128 characters.")

    user_id = f"usr_{uuid4().hex[:12]}"
    now = datetime.now(timezone.utc).isoformat()
    pw_hash = hash_password(password)

    with get_conn() as conn:
        existing = conn.execute(
            "SELECT id FROM users WHERE email = ?", (clean_email,)
        ).fetchone()
        if existing:
            raise ValueError("Unable to create account with these details.")
        conn.execute(
            """
            INSERT INTO users (id, email, name, password_hash, auth_provider, avatar_url, created_at, email_verified)
            VALUES (?, ?, ?, ?, 'password', NULL, ?, 0)
            """,
            (user_id, clean_email, clean_name, pw_hash, now),
        )
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return _public_user(row)


def authenticate_password(email: str, password: str) -> dict[str, Any]:
    init_db()
    clean_email = email.strip().lower()
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE email = ?", (clean_email,)
        ).fetchone()
    # Keep nonexistent and external accounts on the same verification path.
    stored = row["password_hash"] if row and row["password_hash"] else _DUMMY_HASH
    valid = verify_password(password, stored)
    if not row or not row["password_hash"] or not valid or not row["email_verified"]:
        raise ValueError("Invalid email or password.")
    return _public_user(row)


def verify_and_upsert_google_user(id_token: str) -> dict[str, Any]:
    """
    Verify a Google OAuth ID token against Google's tokeninfo endpoint and
    upsert the user record cleanly.
    """
    settings = get_settings()
    if not settings.google_client_id:
        raise ValueError("Google Sign-In is not configured.")
    if not id_token or not 20 <= len(id_token) <= 8192:
        raise ValueError("Missing or invalid Google ID token.")

    resp = httpx.get(
        "https://oauth2.googleapis.com/tokeninfo",
        params={"id_token": id_token},
        timeout=10.0,
    )
    if resp.status_code != 200:
        raise ValueError("Google token verification failed.")

    info = resp.json()
    if info.get("aud") != settings.google_client_id:
        raise ValueError("Google token audience mismatch.")
    if info.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise ValueError("Google token verification failed.")
    if int(info.get("exp", 0)) <= int(datetime.now(timezone.utc).timestamp()) or not info.get("sub"):
        raise ValueError("Google token verification failed.")
    email = str(info.get("email") or "").strip().lower()
    if not email or str(info.get("email_verified")).lower() != "true":
        raise ValueError("Google account email is missing or unverified.")

    name = str(info.get("name") or email.split("@")[0]).strip()
    avatar_url = info.get("picture")
    now = datetime.now(timezone.utc).isoformat()

    init_db()
    with get_conn() as conn:
        existing = conn.execute(
            "SELECT * FROM users WHERE email = ?", (email,)
        ).fetchone()
        if existing:
            # Never merge identities based only on an email address.
            if existing["auth_provider"] != "google":
                raise AccountLinkRequired("This email already has a password account. Sign in with your Noetrix password, or use Forgot password to recover access.")
            if existing["google_sub"] is not None and existing["google_sub"] != info["sub"]:
                raise ValueError("Unable to sign in with these credentials.")
            conn.execute(
                "UPDATE users SET name = ?, avatar_url = ?, google_sub = ? WHERE id = ?",
                (name, avatar_url, info["sub"], existing["id"]),
            )
            row = conn.execute(
                "SELECT * FROM users WHERE id = ?", (existing["id"],)
            ).fetchone()
        else:
            user_id = f"usr_{uuid4().hex[:12]}"
            conn.execute(
                """
                INSERT INTO users (id, email, name, password_hash, auth_provider, avatar_url, created_at, google_sub)
                VALUES (?, ?, ?, NULL, 'google', ?, ?, ?)
                """,
                (user_id, email, name, avatar_url, now, info["sub"]),
            )
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return _public_user(row)


def create_session(user_id: str) -> dict[str, Any]:
    init_db()
    settings = get_settings()
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=settings.session_ttl_days)
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
            (_token_digest(token), user_id, expires.isoformat(), now.isoformat()),
        )
    return {"token": token, "expires_at": expires.isoformat()}


def _token_digest(token):
    return "sha256:" + hashlib.sha256(token.encode()).hexdigest()


def get_user_by_token(token: str | None) -> dict[str, Any] | None:
    if not token:
        return None
    init_db()
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT u.*, s.expires_at
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?
            """,
            (_token_digest(token),),
        ).fetchone()
        if not row:
            return None
        try:
            exp = datetime.fromisoformat(row["expires_at"])
            if exp < datetime.now(timezone.utc):
                conn.execute("DELETE FROM sessions WHERE token = ?", (_token_digest(token),))
                return None
        except Exception:
            return None
    return _public_user(row)


def delete_session(token: str | None) -> None:
    if not token:
        return
    init_db()
    with get_conn() as conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (_token_digest(token),))
