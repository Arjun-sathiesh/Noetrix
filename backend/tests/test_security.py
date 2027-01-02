import json
import time
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient as Anonymous

from app.api.main import app
from app.core.config import get_settings
from app.core.db import get_conn
from app.core import auth
from tests.helpers import TestClient


@pytest.fixture
def owner(tmp_path, monkeypatch):
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    from app.agents import profiler_agent
    monkeypatch.setattr(profiler_agent, "run_task", lambda module, name, state: profiler_agent._ingest(state))
    client = TestClient(app)
    response = client.post("/runs", files={
        "file": ("data.csv", b"name,value,target\n=1+1,1,a\nb,2,b\nc,3,a\nd,4,b\n", "text/csv")})
    assert response.status_code == 200, response.text
    return client, response.json()["run_id"]


@pytest.mark.parametrize("suffix,method", [
    ("", "GET"), ("/artifacts/profile", "GET"), ("/export/clean-csv", "GET"),
    ("/dashboard-meta", "GET"), ("/approve-cleaning", "POST"),
    ("/automl/frame", "POST"), ("/automl/approve", "POST"),
    ("/cloud-consent", "POST"),
    ("/automl/train", "POST"), ("/automl/train-stream", "POST"),
    ("/automl/tune", "POST"), ("/automl/tuned-model/download", "GET"),
    ("/automl/predict-script/download", "GET"),
    ("/automl/models/tree/download", "GET"), ("", "DELETE"),
])
def test_every_dataset_route_checks_ownership(owner, suffix, method):
    client, run = owner
    path = "/runs/" + run + suffix
    anonymous = Anonymous(app, headers={"X-Noetrix-Request":"1"})
    assert anonymous.request(method, path, json={}).status_code == 401
    other = TestClient(app)
    assert other.request(method, path, json={}).status_code == 404
    assert client.request(method, path, headers={"Authorization":"Bearer invalid"}, json={}).status_code == 401


def test_no_guest_listing_csrf_or_cross_origin_access(owner):
    client, run = owner
    assert Anonymous(app).get("/runs").status_code == 401
    assert client.get("/runs", headers={"Authorization":"Bearer invalid"}).status_code == 401
    assert client.post("/runs/" + run + "/approve-cleaning",
                       headers={"X-Noetrix-Request":""}, json={}).status_code == 403
    assert client.delete("/runs/" + run, headers={"Origin":"https://untrusted.example"}).status_code == 403
    assert client.get("/runs/" + run, headers={"Host":"untrusted.example"}).status_code == 400
    public = client.get("/runs/" + run).json()
    assert "raw_data_path" not in public
    assert set(public["artifact_paths"].values()) == {"available"}
    headers = client.get("/runs").headers
    assert headers["x-content-type-options"] == "nosniff"
    assert headers["cache-control"] == "no-store"


def test_csv_safety_and_real_deletion(owner):
    client, run = owner
    result = client.get("/runs/" + run + "/export/clean-csv")
    assert "'=1+1" in result.text
    assert client.delete("/runs/" + run).status_code == 200
    assert client.get("/runs/" + run).status_code == 404
    assert client.get("/runs/" + run + "/artifacts/profile").status_code == 404
    assert not (get_settings().resolved_artifacts_dir / run).exists()
    from app.orchestrator.graph import get_orchestrator
    assert not get_orchestrator().get_state({"configurable":{"thread_id":run}}).values


@pytest.mark.parametrize("endpoint", ["train", "train-stream", "tune"])
def test_confirmed_flag_cannot_replace_server_approval(owner, endpoint):
    client, run = owner
    spec = {"goal":"Predict target","task_type":"binary_cls","target_column":"target",
            "metric":"f1","confirmed":True}
    payload = {"ml_spec":spec}
    if endpoint == "tune":
        payload["model_key"] = "decision_tree_cls"
    response = client.post("/runs/" + run + "/automl/" + endpoint, json=payload)
    assert response.status_code == 409


def test_approval_bound_to_settings_and_unreviewed_downloads(owner):
    client, run = owner
    base = "/runs/" + run + "/automl"
    spec = client.post(base + "/frame", json={"goal":"Predict target"}).json()["ml_spec"]
    approved = client.post(base + "/approve", json={"ml_spec":spec})
    assert approved.status_code == 200
    spec = approved.json()["ml_spec"]
    assert client.post(base + "/train", json={"ml_spec":{**spec,"cv_folds":2}}).status_code == 409
    from app.core.artifacts import ArtifactStore
    folder = ArtifactStore().run_dir(run)
    (folder / "models").mkdir()
    (folder / "models" / "tree.joblib").write_bytes(b"unreviewed")
    (folder / "tuned_model.joblib").write_bytes(b"unreviewed")
    assert client.get(base + "/models/tree/download").status_code == 404
    assert client.get(base + "/tuned-model/download").status_code == 404
    assert client.post(base + "/frame", json={"goal":"Predict target"}).status_code == 200
    assert client.post(base + "/train", json={"ml_spec":spec}).status_code == 409


def test_google_fails_closed_and_never_links_password_accounts(tmp_path, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "")
    get_settings.cache_clear()
    with patch.object(auth.httpx, "get") as verify:
        with pytest.raises(ValueError):
            auth.verify_and_upsert_google_user("mock-token-long-enough")
        verify.assert_not_called()
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "correct-client")
    get_settings.cache_clear()
    user = auth.create_user_with_password("collision@example.test", "Owner", "test-password-123")
    class Token:
        status_code = 200
        def json(self):
            return {"aud":"correct-client","iss":"https://accounts.google.com",
                    "exp":int(time.time()) + 600,"sub":"google-user","email_verified":"true",
                    "email":"collision@example.test"}
    with patch.object(auth.httpx, "get", return_value=Token()):
        with pytest.raises(ValueError):
            auth.verify_and_upsert_google_user("mock-token-long-enough")
    with get_conn() as conn:
        assert conn.execute("SELECT auth_provider FROM users WHERE id = ?", (user["id"],)).fetchone()[0] == "password"


def test_rate_limits_and_body_limits(monkeypatch):
    client = TestClient(app)
    monkeypatch.setenv("REQUESTS_PER_MINUTE", "1")
    get_settings.cache_clear()
    assert client.get("/health").status_code == 200
    assert client.get("/health").status_code == 429
    monkeypatch.setenv("REQUESTS_PER_MINUTE", "100")
    get_settings.cache_clear()
    assert client.post("/auth/login", content=b"x" * 256001).status_code == 413


def test_expired_session_and_leases(owner):
    client, run = owner
    from app.core.security import lease
    assert lease(run, client.user["id"])
    assert client.delete("/runs/" + run).status_code == 409
    with get_conn() as conn:
        conn.execute("DELETE FROM job_leases")
        conn.execute("UPDATE sessions SET expires_at = '2000-01-01T00:00:00+00:00'")
    assert client.get("/runs").status_code == 401


def test_artifact_paths_and_workbook_limits(tmp_path, monkeypatch):
    from app.core.artifacts import ArtifactStore
    from app.tools.ingestion import load_dataset_with_meta
    import zipfile
    store = ArtifactStore(tmp_path / "data")
    with pytest.raises(ValueError):
        store.path_for("abc", "../outside")
    workbook = tmp_path / "large.xlsx"
    with zipfile.ZipFile(workbook, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("large", b"x" * 1024 * 1024 * 2)
    monkeypatch.setenv("MAX_EXPANDED_MB", "1")
    get_settings.cache_clear()
    with pytest.raises(ValueError, match="expansion"):
        load_dataset_with_meta(workbook)


def test_isolated_worker_is_terminated_on_timeout(monkeypatch):
    from app.core.jobs import run_task
    monkeypatch.setenv("JOB_TIMEOUT_SECONDS", "1")
    get_settings.cache_clear()
    start = time.monotonic()
    with pytest.raises(ValueError, match="time limit"):
        run_task("time", "sleep", 60)
    assert time.monotonic() - start < 10


def test_model_calls_require_explicit_cloud_consent(monkeypatch):
    from app.core.llm import get_llm
    from app.core.model_policy import guarded_node, cloud_allowed
    monkeypatch.setenv("GEMINI_API_KEY", "not-a-real-key")
    get_settings.cache_clear()
    assert get_llm() is None
    @guarded_node
    def inspect_policy(state):
        return cloud_allowed.get()
    assert inspect_policy({}) is False
    assert inspect_policy({"allow_cloud_analysis": True}) is True
    assert cloud_allowed.get() is False


def test_owner_can_change_cloud_consent_for_existing_dataset(owner):
    client, run = owner
    assert client.get("/runs/" + run).json()["allow_cloud_analysis"] is False
    for allowed in (True, False):
        response = client.post("/runs/" + run + "/cloud-consent",
                               json={"allow_cloud_analysis":allowed})
        assert response.status_code == 200
        state = client.get("/runs/" + run).json()
        assert state["allow_cloud_analysis"] is allowed
        assert state["agent_messages"][-1]["sender"] == "user"


def test_guardrails_redact_common_identifiers():
    from app.agents.guardrails import invoke
    from app.core.state import ProfileInsight
    class Model:
        def with_structured_output(self, schema):
            return self
        def invoke(self, messages):
            assert "private@example.test" not in str(messages)
            assert "[REDACTED]" in str(messages)
            return ProfileInsight(overview="Review complete")
    invoke(Model(), ProfileInsight, "Describe private@example.test")
