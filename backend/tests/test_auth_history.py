from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

from app.api.main import app
from app.core.config import get_settings
from app.core.db import get_run_record, init_db


def test_signup_login_me_logout_and_errors(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "auth_test.db"))
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path / "artifacts"))
    get_settings.cache_clear()
    init_db()

    client = TestClient(app)

    # Signup succeeds
    r1 = client.post(
        "/auth/signup",
        json={"email": "alice@example.com", "name": "Alice", "password": "secretpassword"},
    )
    assert r1.status_code == 200
    token = r1.json()["token"]
    assert r1.json()["user"]["email"] == "alice@example.com"
    assert r1.json()["user"]["auth_provider"] == "password"

    # Duplicate email rejected
    r_dup = client.post(
        "/auth/signup",
        json={"email": "alice@example.com", "name": "Alice2", "password": "secretpassword"},
    )
    assert r_dup.status_code == 400

    # Wrong password rejected
    r_bad = client.post(
        "/auth/login",
        json={"email": "alice@example.com", "password": "wrongpassword"},
    )
    assert r_bad.status_code == 401

    # Valid login + /auth/me
    r_login = client.post(
        "/auth/login",
        json={"email": "alice@example.com", "password": "secretpassword"},
    )
    assert r_login.status_code == 200
    login_token = r_login.json()["token"]

    me = client.get("/auth/me", headers={"Authorization": f"Bearer {login_token}"})
    assert me.status_code == 200
    assert me.json()["user"]["name"] == "Alice"

    # Logout revokes token
    client.post("/auth/logout", headers={"Authorization": f"Bearer {token}"})
    me_after = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_after.status_code == 401


def test_sqlite_run_history_scoping_and_delete(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "hist_test.db"))
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path / "artifacts"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    init_db()

    client = TestClient(app)

    alice = client.post(
        "/auth/signup",
        json={"email": "a@example.com", "name": "Alice", "password": "password1"},
    ).json()
    bob = client.post(
        "/auth/signup",
        json={"email": "b@example.com", "name": "Bob", "password": "password2"},
    ).json()

    df = pd.DataFrame({"x": [1, 2, 3, 4], "y": ["a", "b", "a", "b"]})
    csv_bytes = df.to_csv(index=False).encode("utf-8")

    # Alice uploads a dataset
    up = client.post(
        "/runs",
        headers={"Authorization": f"Bearer {alice['token']}"},
        files={"file": ("alice_data.csv", csv_bytes, "text/csv")},
    )
    assert up.status_code == 200
    run_id = up.json()["run_id"]

    # Saved cleanly in SQLite with Alice's user_id
    rec = get_run_record(run_id)
    assert rec is not None
    assert rec["user_id"] == alice["user"]["id"]

    # Alice sees her run; Bob does NOT
    alice_hist = client.get("/runs", headers={"Authorization": f"Bearer {alice['token']}"})
    assert alice_hist.status_code == 200
    assert any(r["run_id"] == run_id for r in alice_hist.json()["runs"])

    bob_hist = client.get("/runs", headers={"Authorization": f"Bearer {bob['token']}"})
    assert bob_hist.status_code == 200
    assert all(r["run_id"] != run_id for r in bob_hist.json()["runs"])

    # Bob cannot delete Alice's run
    bob_del = client.delete(
        f"/runs/{run_id}",
        headers={"Authorization": f"Bearer {bob['token']}"},
    )
    assert bob_del.status_code == 404

    # Alice can delete her own run
    alice_del = client.delete(
        f"/runs/{run_id}",
        headers={"Authorization": f"Bearer {alice['token']}"},
    )
    assert alice_del.status_code == 200
    assert get_run_record(run_id) is None
