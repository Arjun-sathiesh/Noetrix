from functools import lru_cache
from pathlib import Path
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Noetrix API"
    llm_provider: str = "gemini"
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.5-flash-lite"

    artifacts_dir: Path = Path("../artifacts")
    database_path: Path = Path("../artifacts/noetrix.db")
    max_upload_mb: int = 100
    cors_origins: str = "http://localhost:3000"
    google_client_id: str | None = None
    session_ttl_days: int = 1
    secure_cookies: bool = False
    production: bool = False
    allowed_hosts: str = "localhost,127.0.0.1,testserver"
    max_rows: int = 200_000
    max_columns: int = 200
    max_cells: int = 10_000_000
    max_expanded_mb: int = 200
    max_storage_mb: int = 2048
    max_runs_per_user: int = 30
    max_jobs: int = 2
    job_timeout_seconds: int = 600
    job_memory_mb: int = 2048
    requests_per_minute: int = 120
    auth_attempts_per_minute: int = 10
    jobs_per_hour: int = 30
    llm_send_sensitive_data: bool = False
    email_mfa: bool = False
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_sender: str = "no-reply@localhost"
    frontend_url: str = "http://localhost:3000"

    @model_validator(mode="after")
    def validate_security(self):
        if self.production and (not self.email_mfa or not self.smtp_host or not self.frontend_url.startswith("https://")):
            raise ValueError("Production requires email MFA, SMTP and an HTTPS frontend URL")
        if self.production and (
            not self.secure_cookies or "*" in self.allowed_hosts or "*" in self.cors_origins
            or any(not origin.startswith("https://") for origin in self.cors_origin_list)
        ):
            raise ValueError("Production requires secure cookies, explicit hosts and HTTPS origins")
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def resolved_artifacts_dir(self) -> Path:
        return self.artifacts_dir.resolve()

    @property
    def resolved_database_path(self) -> Path:
        path = self.database_path.resolve()
        path.parent.mkdir(parents=True, exist_ok=True)
        return path


@lru_cache
def get_settings() -> Settings:
    return Settings()
