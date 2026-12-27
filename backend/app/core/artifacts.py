import json
from pathlib import Path
from typing import Any
import pandas as pd

from app.core.config import get_settings


def _prepare_df_for_parquet(df: pd.DataFrame) -> pd.DataFrame:
    """
    Make mixed-type object columns safe for PyArrow Parquet serialization
    without crashing when a column mixes ints, floats, and strings.
    """
    safe = df.copy()
    for col in safe.columns:
        if pd.api.types.is_object_dtype(safe[col]):
            safe[col] = safe[col].map(
                lambda v: None if pd.isna(v) else (v if isinstance(v, (str, bytes)) else str(v))
            )
            safe[col] = safe[col].astype("string")
    return safe


class ArtifactStore:
    """Manages per-run heavy artifacts (Parquet, JSON, PNG, Joblib) outside LLM state."""

    def __init__(self, base_dir: Path | None = None) -> None:
        self.base_dir = (base_dir or get_settings().resolved_artifacts_dir).resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def run_dir(self, run_id: str) -> Path:
        safe_id = "".join(c for c in run_id if c.isalnum() or c in ("-", "_"))
        if not safe_id:
            raise ValueError(f"Invalid run_id: {run_id!r}")
        path = (self.base_dir / safe_id).resolve()
        if path.parent != self.base_dir:
            raise ValueError("Resolved run path escapes artifacts directory")
        path.mkdir(parents=True, exist_ok=True)
        return path

    def path_for(self, run_id: str, filename: str) -> Path:
        return self.run_dir(run_id) / filename

    def save_bytes(self, run_id: str, filename: str, content: bytes) -> str:
        path = self.path_for(run_id, filename)
        path.write_bytes(content)
        return str(path)

    def save_parquet(self, run_id: str, filename: str, df: pd.DataFrame) -> str:
        path = self.path_for(run_id, filename)
        _prepare_df_for_parquet(df).to_parquet(path, index=False)
        return str(path)

    def load_parquet(self, path: str | Path) -> pd.DataFrame:
        return pd.read_parquet(Path(path))

    def save_json(self, run_id: str, filename: str, payload: Any) -> str:
        path = self.path_for(run_id, filename)
        path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")
        return str(path)

    def load_json(self, path: str | Path) -> Any:
        return json.loads(Path(path).read_text(encoding="utf-8"))
