
import pytest
from app.core.config import get_settings
from app.orchestrator.graph import get_orchestrator

@pytest.fixture(autouse=True)
def isolated_security_database(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "isolated.db"))
    monkeypatch.setenv("REQUESTS_PER_MINUTE", "10000")
    monkeypatch.setenv("AUTH_ATTEMPTS_PER_MINUTE", "10000")
    monkeypatch.setenv("JOBS_PER_HOUR", "10000")
    get_settings.cache_clear()
    get_orchestrator.cache_clear()
    yield
    get_settings.cache_clear()
    get_orchestrator.cache_clear()
