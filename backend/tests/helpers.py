
from uuid import uuid4
from fastapi.testclient import TestClient as BaseClient
from app.core.auth import create_user_with_password, create_session
from app.core.db import get_conn


class TestClient(BaseClient):
    __test__ = False
    def __init__(self, app, **kwargs):
        kwargs.setdefault("headers", {"X-Noetrix-Request": "1"})
        super().__init__(app, **kwargs)
        self.user = create_user_with_password(uuid4().hex + "@example.test", "Test User", "test-password-123")
        with get_conn() as conn:
            conn.execute("UPDATE users SET email_verified = 1 WHERE id = ?", (self.user["id"],))
        token = create_session(self.user["id"])["token"]
        self.cookies.set("noetrix_session", token)


def approve(client, run_id, spec):
    base = "/runs/" + run_id + "/automl"
    # A framing request must precede review. User edits are explicitly approved.
    response = client.post(base + "/frame", json={"goal": spec["goal"]})
    assert response.status_code == 200, response.text
    response = client.post(base + "/approve", json={"ml_spec": spec})
    assert response.status_code == 200, response.text
    return response.json()["ml_spec"]
