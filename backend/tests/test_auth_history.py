
import re
from pathlib import Path
from fastapi.testclient import TestClient as Anonymous
from tests.helpers import TestClient
from app.api.main import app
from app.core.config import get_settings
from app.core.db import get_conn, get_run_record


def test_signup_verify_login_cookie_logout(tmp_path, monkeypatch):
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path / "artifacts"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    client = Anonymous(app, headers={"X-Noetrix-Request": "1"})
    data = {"email":"alice@example.test", "name":"Alice", "password":"secret-password-123"}
    signup = client.post("/auth/signup", json=data)
    assert signup.status_code == 200 and "token" not in signup.json()
    assert client.get("/auth/me").status_code == 401
    assert client.post("/auth/login", json=data).status_code == 401
    assert client.post("/auth/signup", json=data).json() == signup.json()
    mail = next((get_settings().resolved_database_path.parent / "local-mail").glob("*.eml")).read_text()
    # EmailMessage can wrap long links. Decode the content before extracting the token.
    from email import message_from_string
    from email.policy import default
    body = message_from_string(mail, policy=default).get_content()
    token = re.search(r"verify=([A-Za-z0-9_-]+)", body)[1]
    assert client.post("/auth/verify", json={"token":token}).status_code == 200
    assert client.post("/auth/verify", json={"token":token}).status_code == 400
    login = client.post("/auth/login", json=data)
    assert login.status_code == 200 and "token" not in login.json()
    assert "HttpOnly" in login.headers["set-cookie"] and "SameSite=lax" in login.headers["set-cookie"]
    token = client.cookies.get("noetrix_session")
    with get_conn() as conn:
        stored = conn.execute("SELECT token FROM sessions").fetchone()["token"]
    assert stored != token and stored.startswith("sha256:")
    assert client.get("/auth/me").json()["user"]["email"] == data["email"]
    assert client.post("/auth/logout").status_code == 200
    assert client.get("/auth/me", headers={"Authorization":"Bearer " + token}).status_code == 401


def test_sqlite_run_history_scoping_and_delete(tmp_path, monkeypatch):
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path / "artifacts"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    alice, bob = TestClient(app), TestClient(app)
    uploaded = alice.post("/runs", files={"file":("a.csv", b"x,y\n1,a\n2,b\n3,a\n", "text/csv")})
    assert uploaded.status_code == 200, uploaded.text
    run_id = uploaded.json()["run_id"]
    assert get_run_record(run_id)["user_id"] == alice.user["id"]
    assert any(r["run_id"] == run_id for r in alice.get("/runs").json()["runs"])
    assert not bob.get("/runs").json()["runs"]
    assert bob.get("/runs/" + run_id).status_code == 404
    assert bob.delete("/runs/" + run_id).status_code == 404
    assert alice.delete("/runs/" + run_id).status_code == 200
    assert get_run_record(run_id) is None
    assert alice.get("/runs/" + run_id).status_code == 404
    assert not (get_settings().resolved_artifacts_dir / run_id).exists()
