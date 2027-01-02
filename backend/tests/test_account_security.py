import re
import pytest
from starlette.background import BackgroundTasks
from app.core.auth import create_user_with_password, create_session, get_user_by_token, authenticate_password
from app.core.db import get_conn
from app.core.verification import request_link, reset_password, begin_login_challenge, complete_login_challenge


def account():
    user = create_user_with_password("security@example.com", "Security", "original-password-123")
    with get_conn() as conn:
        conn.execute("UPDATE users SET email_verified=1 WHERE id=?", (user["id"],))
    return user


def test_reset_is_single_use_and_revokes_sessions():
    user = account()
    session = create_session(user["id"])
    tasks = BackgroundTasks()
    request_link(user["email"], "reset", tasks)
    message = tasks.tasks[0].args[0]
    token = re.search(r"reset=([A-Za-z0-9_-]+)", message.get_content()).group(1)
    reset_password(token, "replacement-password-123")
    assert authenticate_password(user["email"], "replacement-password-123")
    assert get_user_by_token(session["token"]) is None
    with pytest.raises(ValueError):
        reset_password(token, "another-password-123")


def test_mfa_expiry_attempts_and_single_use():
    user = account()
    tasks = BackgroundTasks()
    challenge = begin_login_challenge(user, tasks)
    code = re.search(r"code is (\d{8})", tasks.tasks[0].args[0].get_content()).group(1)
    for _ in range(5):
        with pytest.raises(ValueError):
            complete_login_challenge(challenge, "invalid")
    with pytest.raises(ValueError):
        complete_login_challenge(challenge, code)
    tasks = BackgroundTasks()
    challenge = begin_login_challenge(user, tasks)
    code = re.search(r"code is (\d{8})", tasks.tasks[0].args[0].get_content()).group(1)
    assert complete_login_challenge(challenge, code)["id"] == user["id"]
    with pytest.raises(ValueError):
        complete_login_challenge(challenge, code)


def test_http_mfa_does_not_issue_session_before_code(monkeypatch):
    from fastapi.testclient import TestClient
    from app.api.main import app
    from app.core.config import get_settings
    user = account()
    monkeypatch.setenv("EMAIL_MFA", "true")
    get_settings.cache_clear()
    with TestClient(app, headers={"X-Noetrix-Request": "1"}) as client:
        response = client.post("/auth/login", json={"email": user["email"], "password": "original-password-123"})
        assert response.status_code == 202
        assert "noetrix_session" not in client.cookies
        assert client.get("/runs").status_code == 401


def test_retention_preview_preserves_data(tmp_path, monkeypatch, capsys):
    import sys
    from app.core.db import upsert_run
    from app.core.retention import main
    from app.core.config import get_settings
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path / "artifacts"))
    get_settings.cache_clear()
    user = account()
    run_id = "abcdef123456"
    upsert_run(run_id, {"dataset_name": "test.csv"}, user["id"])
    directory = tmp_path / "artifacts" / run_id
    directory.mkdir(parents=True)
    (directory / "data.csv").write_text("safe")
    with get_conn() as conn:
        conn.execute("UPDATE runs SET updated_at='2000-01-01' WHERE run_id=?", (run_id,))
    monkeypatch.setattr(sys, "argv", ["retention", "--days", "30"])
    main()
    assert (directory / "data.csv").exists()
    monkeypatch.setattr(sys, "argv", ["retention", "--days", "30", "--apply"])
    main()
    assert not directory.exists()
