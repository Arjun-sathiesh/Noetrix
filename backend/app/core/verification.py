"""Email ownership verification with generic public registration responses."""
import secrets
import time
import smtplib
import ssl
from email.message import EmailMessage
from pathlib import Path

from app.core.auth import _token_digest, create_user_with_password
from app.core.config import get_settings
from app.core.db import get_conn


def register(email, name, password, background=None):
    cfg = get_settings()
    if cfg.production and not cfg.smtp_host:
        raise ValueError("Registration email delivery is not configured.")
    try:
        user = create_user_with_password(email, name, password)
    except ValueError:
        # Registration must not disclose whether an email is registered.
        return
    token = secrets.token_urlsafe(32)
    with get_conn() as conn:
        conn.execute("INSERT INTO email_verifications VALUES (?, ?, ?)",
                     (_token_digest(token), user["id"], time.time() + 3600))
    message = EmailMessage()
    message["Subject"] = "Verify your Noetrix account"
    message["From"] = cfg.smtp_sender
    message["To"] = email.strip().lower()
    message.set_content("Verify your email to activate your account. This link expires in one hour.\n"
                        + cfg.frontend_url.rstrip("/") + "/login#verify=" + token)
    if background is not None:
        background.add_task(_deliver, message)
    else:
        _deliver(message)


def _deliver(message):
    cfg = get_settings()
    if cfg.smtp_host:
        with smtplib.SMTP(cfg.smtp_host, cfg.smtp_port, timeout=15) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            if cfg.smtp_user:
                smtp.login(cfg.smtp_user, cfg.smtp_password or "")
            smtp.send_message(message)
    else:
        # Local development only. Never served through the application API.
        outbox = cfg.resolved_database_path.parent / "local-mail"
        outbox.mkdir(exist_ok=True)
        path = outbox / (secrets.token_hex(16) + ".eml")
        path.write_text(message.as_string(), encoding="utf-8")
        path.chmod(0o600)


def verify(token):
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM email_verifications WHERE token = ? AND expires > ?",
                           (_token_digest(token), time.time())).fetchone()
        if not row:
            raise ValueError("Invalid or expired verification link.")
        conn.execute("UPDATE users SET email_verified = 1 WHERE id = ?", (row["user_id"],))
        conn.execute("DELETE FROM email_verifications WHERE user_id = ?", (row["user_id"],))


def request_link(email, purpose, background):
    """Issue recovery mail without disclosing account existence."""
    from app.core.security import limit
    cfg = get_settings()
    if cfg.production and not cfg.smtp_host:
        raise ValueError("Email delivery unavailable.")
    clean = email.strip().lower()
    if not limit("recovery:" + clean, 3, 3600):
        return
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (clean,)).fetchone()
        if not row or row["auth_provider"] != "password":
            return
        if purpose == "verify" and row["email_verified"]:
            return
        table = "email_verifications" if purpose == "verify" else "password_resets"
        token = secrets.token_urlsafe(32)
        # Keep older links usable until redeemed, so mail flooding cannot revoke a link.
        conn.execute(f"DELETE FROM {table} WHERE expires < ?", (time.time(),))
        conn.execute(f"INSERT INTO {table} VALUES (?, ?, ?)",
                     (_token_digest(token), row["id"], time.time() + 1800))
    message = EmailMessage()
    message["Subject"] = "Noetrix account " + ("verification" if purpose == "verify" else "recovery")
    message["From"], message["To"] = cfg.smtp_sender, clean
    message.set_content("This link expires in 30 minutes. Ignore this email if you did not request it.\n"
                        + cfg.frontend_url.rstrip("/") + "/login#" + purpose + "=" + token)
    background.add_task(_deliver, message)


def reset_password(token, password):
    from app.core.auth import hash_password
    if not 12 <= len(password) <= 128:
        raise ValueError("Password must contain 12 to 128 characters.")
    hashed = hash_password(password)
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM password_resets WHERE token = ? AND expires > ?",
                           (_token_digest(token), time.time())).fetchone()
        if not row:
            raise ValueError("Invalid or expired recovery link.")
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hashed, row["user_id"]))
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (row["user_id"],))
        conn.execute("DELETE FROM login_challenges WHERE user_id = ?", (row["user_id"],))
        conn.execute("DELETE FROM password_resets WHERE user_id = ?", (row["user_id"],))


def begin_login_challenge(user, background):
    from app.core.security import limit
    if not limit("mfa-mail:" + user["id"], 3, 600):
        raise ValueError("Try again later.")
    challenge, code = secrets.token_urlsafe(32), str(secrets.randbelow(100_000_000)).zfill(8)
    with get_conn() as conn:
        conn.execute("DELETE FROM login_challenges WHERE expires < ?", (time.time(),))
        conn.execute("INSERT INTO login_challenges(id,user_id,digest,expires) VALUES(?,?,?,?)",
                     (challenge, user["id"], _token_digest(challenge + code), time.time() + 300))
    message = EmailMessage()
    message["Subject"], message["From"], message["To"] = "Noetrix sign-in code", get_settings().smtp_sender, user["email"]
    message.set_content("Your sign-in code is " + code + ". It expires in five minutes.")
    background.add_task(_deliver, message)
    return challenge


def complete_login_challenge(challenge, code):
    import hmac
    from app.core.auth import _public_user
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM login_challenges WHERE id = ?", (challenge,)).fetchone()
        if not row or row["expires"] <= time.time() or row["attempts"] >= 5:
            raise ValueError("Invalid sign-in code.")
        valid = hmac.compare_digest(row["digest"], _token_digest(challenge + code))
        conn.execute("UPDATE login_challenges SET attempts = attempts + 1 WHERE id = ?", (challenge,))
        if valid:
            user = conn.execute("SELECT * FROM users WHERE id = ?", (row["user_id"],)).fetchone()
            conn.execute("DELETE FROM login_challenges WHERE user_id = ?", (row["user_id"],))
    # Commit failed-attempt counter before raising.
    if not valid:
        raise ValueError("Invalid sign-in code.")
    return _public_user(user)
