from functools import lru_cache
from pathlib import Path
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
    session_ttl_days: int = 14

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
