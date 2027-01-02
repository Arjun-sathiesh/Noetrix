"""Scheduled retention maintenance. Run while the API is stopped to avoid checkpoint races."""
import argparse
import shutil
import re
import time
from datetime import datetime, timedelta, timezone
from app.core.db import init_db, get_conn
from app.core.artifacts import ArtifactStore
from app.core.config import get_settings


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--days", type=int, required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.days < 1:
        parser.error("days must be positive")
    init_db()
    cutoff = (datetime.now(timezone.utc) - timedelta(days=args.days)).isoformat()
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if conn.execute("SELECT 1 FROM job_leases WHERE expires > ?", (time.time(),)).fetchone():
            raise RuntimeError("Processing is active. Stop the API before maintenance.")
        rows = conn.execute("SELECT run_id FROM runs WHERE updated_at < ?", (cutoff,)).fetchall()
        for row in rows:
            run_id = row["run_id"]
            if not re.fullmatch(r"[a-f0-9]{12}", run_id):
                raise RuntimeError("Unexpected run identifier")
            store = ArtifactStore()
            directory = (store.base_dir / run_id).resolve()
            if directory.parent != store.base_dir:
                raise RuntimeError("Invalid artifact directory")
            if args.apply:
                if directory.exists():
                    shutil.rmtree(directory)
                conn.execute("DELETE FROM runs WHERE run_id=?", (run_id,))
        print(f"{'Deleted' if args.apply else 'Would delete'} {len(rows)} expired datasets")
    if args.apply:
        outbox = get_settings().resolved_database_path.parent / "local-mail"
        if outbox.is_dir():
            for item in outbox.glob("*.eml"):
                if not item.is_symlink() and item.stat().st_mtime < time.time() - 86400:
                    item.unlink()


if __name__ == "__main__":
    main()
