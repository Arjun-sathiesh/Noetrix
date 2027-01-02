"""Lightweight SQLite persistence layer for users, sessions, and dataset run history."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.config import get_settings


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_db_path() -> Path:
    return get_settings().resolved_database_path


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(get_db_path()), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    """Create tables idempotently on startup or first access."""
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                password_hash TEXT,
                auth_provider TEXT NOT NULL DEFAULT 'password',
                avatar_url TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS runs (
                run_id TEXT PRIMARY KEY,
                user_id TEXT,
                dataset_name TEXT NOT NULL,
                stage TEXT NOT NULL,
                row_count INTEGER DEFAULT 0,
                column_count INTEGER DEFAULT 0,
                state_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
            );

            CREATE INDEX IF NOT EXISTS idx_runs_user_updated
            ON runs (user_id, updated_at DESC);
            """
        )

        columns = {r["name"] for r in conn.execute("PRAGMA table_info(users)")}
        if "google_sub" not in columns:
            conn.execute("ALTER TABLE users ADD COLUMN google_sub TEXT")
        conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_google_sub ON users(google_sub)")
        if "email_verified" not in columns:
            conn.execute("ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1")
        conn.execute("""CREATE TABLE IF NOT EXISTS email_verifications (
            token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires REAL NOT NULL,
            FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE)""")
        # Revoke legacy plaintext sessions rather than keeping reusable tokens.
        conn.execute("DELETE FROM sessions WHERE token NOT LIKE 'sha256:%'")
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS login_challenges (
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL, digest TEXT NOT NULL,
                expires REAL NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);
            CREATE TABLE IF NOT EXISTS password_resets (
                token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires REAL NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);
            CREATE TABLE IF NOT EXISTS security_limits (
                key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS job_leases (
                key TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires REAL NOT NULL);
        """)


def upsert_run(
    run_id: str,
    state: dict[str, Any],
    user_id: str | None = None,
) -> None:
    init_db()
    now = _now_iso()
    summary = state.get("schema_summary") or {}
    dataset_name = str(state.get("dataset_name") or "dataset")
    stage = str(state.get("stage") or "uploaded")
    row_count = int(summary.get("row_count") or 0)
    column_count = int(summary.get("column_count") or 0)
    state_json = json.dumps(state, default=str)

    with get_conn() as conn:
        existing = conn.execute(
            "SELECT user_id, created_at FROM runs WHERE run_id = ?", (run_id,)
        ).fetchone()
        if existing:
            keep_user = user_id if user_id is not None else existing["user_id"]
            conn.execute(
                """
                UPDATE runs
                SET user_id = ?, dataset_name = ?, stage = ?, row_count = ?,
                    column_count = ?, state_json = ?, updated_at = ?
                WHERE run_id = ?
                """,
                (keep_user, dataset_name, stage, row_count, column_count, state_json, now, run_id),
            )
        else:
            conn.execute(
                """
                INSERT INTO runs (
                    run_id, user_id, dataset_name, stage, row_count,
                    column_count, state_json, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run_id,
                    user_id,
                    dataset_name,
                    stage,
                    row_count,
                    column_count,
                    state_json,
                    now,
                    now,
                ),
            )


def get_run_record(run_id: str) -> dict[str, Any] | None:
    init_db()
    with get_conn() as conn:
        row = conn.execute(
            "SELECT run_id, user_id, state_json, created_at, updated_at FROM runs WHERE run_id = ?",
            (run_id,),
        ).fetchone()
    if not row:
        return None
    return {
        "run_id": row["run_id"],
        "user_id": row["user_id"],
        "state": json.loads(row["state_json"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def list_runs_for_user(user_id: str | None) -> list[dict[str, Any]]:
    if not user_id:
        return []
    init_db()
    with get_conn() as conn:
        if user_id:
            rows = conn.execute(
                """
                SELECT run_id, dataset_name, stage, row_count, column_count,
                       state_json, created_at, updated_at
                FROM runs
                WHERE user_id = ?
                ORDER BY updated_at DESC
                LIMIT 100
                """,
                (user_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT run_id, dataset_name, stage, row_count, column_count,
                       state_json, created_at, updated_at
                FROM runs
                ORDER BY updated_at DESC
                LIMIT 50
                """
            ).fetchall()

    results: list[dict[str, Any]] = []
    for row in rows:
        try:
            state = json.loads(row["state_json"])
        except Exception:
            state = {}
        paths = state.get("artifact_paths") or {}
        results.append(
            {
                "run_id": row["run_id"],
                "dataset_name": row["dataset_name"],
                "stage": row["stage"],
                "row_count": row["row_count"],
                "column_count": row["column_count"],
                "has_dashboard": bool("eda" in paths or state.get("clean_data_path")),
                "has_automl": bool("leaderboard" in paths),
                "has_tuning": bool("tuning_result" in paths),
                "created_at": row["created_at"],
                "updated_at": row["updated_at"],
            }
        )
    return results


def delete_run_record(run_id: str, user_id: str | None = None) -> bool:
    if not user_id:
        return False
    init_db()
    with get_conn() as conn:
        if user_id:
            cur = conn.execute(
                "DELETE FROM runs WHERE run_id = ? AND user_id = ?",
                (run_id, user_id),
            )
        else:
            cur = conn.execute("DELETE FROM runs WHERE run_id = ?", (run_id,))
        return cur.rowcount > 0
