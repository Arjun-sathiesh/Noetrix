from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from tests.helpers import TestClient, approve as approve_ml

from app.api.main import app
from app.agents.automl_agent import frame_ml_problem
from app.tools.automl import run_automl_training


def _make_churn_df() -> pd.DataFrame:
    rng = np.random.default_rng(42)
    n = 90
    tenure = rng.integers(1, 60, size=n)
    monthly = rng.normal(70, 20, size=n).clip(20, 140)
    plan = rng.choice(["Basic", "Pro", "Enterprise"], size=n)
    logit = -0.05 * tenure + 0.03 * monthly + np.where(plan == "Basic", 0.6, -0.4) - 1.2
    prob = 1 / (1 + np.exp(-logit))
    churn = np.where(rng.uniform(size=n) < prob, "Yes", "No")
    return pd.DataFrame(
        {
            "customer_id": [f"CUST-{i}" for i in range(n)],
            "tenure": tenure,
            "monthly_spend": np.round(monthly, 2),
            "plan": plan,
            "churn": churn,
        }
    )


def _make_regression_df() -> pd.DataFrame:
    rng = np.random.default_rng(7)
    n = 80
    sqft = rng.normal(1800, 450, size=n).clip(600, 3500)
    rooms = rng.integers(1, 6, size=n)
    city = rng.choice(["NY", "SF", "LA"], size=n)
    price = sqft * 220 + rooms * 30000 + rng.normal(0, 15000, size=n)
    return pd.DataFrame(
        {"sqft": np.round(sqft, 1), "rooms": rooms, "city": city, "price": np.round(price, 2)}
    )


def test_ml_framing_heuristic_classification_regression_clustering(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "")
    from app.core.config import get_settings

    get_settings.cache_clear()

    summary = {
        "row_count": 90,
        "column_count": 5,
        "columns": [
            {"name": "customer_id", "role": "id_like", "n_unique": 90},
            {"name": "tenure", "role": "numeric", "n_unique": 45},
            {"name": "monthly_spend", "role": "numeric", "n_unique": 85},
            {"name": "plan", "role": "categorical", "n_unique": 3},
            {"name": "churn", "role": "categorical", "n_unique": 2},
        ],
        "candidate_targets": ["churn"],
    }

    spec_cls, _ = frame_ml_problem("Predict customer churn", summary)
    assert spec_cls["task_type"] == "binary_cls"
    assert spec_cls["target_column"] == "churn"
    assert "customer_id" in spec_cls["excluded_columns"]

    spec_clu, _ = frame_ml_problem("Segment and cluster customers into groups", summary)
    assert spec_clu["task_type"] == "clustering"
    assert spec_clu["target_column"] is None


def test_automl_binary_cls_regression_and_clustering(tmp_path: Path):
    # Binary classification
    cls_df = _make_churn_df()
    cls_res = run_automl_training(
        cls_df,
        {
            "task_type": "binary_cls",
            "target_column": "churn",
            "metric": "f1",
            "cv_folds": 3,
            "excluded_columns": ["customer_id"],
        },
        tmp_path / "cls_models",
    )
    assert len(cls_res["leaderboard"]) >= 6
    assert cls_res["best_model"] is not None
    artifact = tmp_path / "cls_models" / cls_res["best_model"]["artifact_file"]
    assert artifact.exists()
    loaded = joblib.load(artifact)
    assert "pipeline" in loaded and loaded["task_type"] == "binary_cls"

    # Regression
    reg_df = _make_regression_df()
    reg_res = run_automl_training(
        reg_df,
        {
            "task_type": "regression",
            "target_column": "price",
            "metric": "rmse",
            "cv_folds": 3,
            "excluded_columns": [],
        },
        tmp_path / "reg_models",
    )
    assert len(reg_res["leaderboard"]) >= 6
    assert reg_res["best_model"]["metrics"]["r2"] > 0.7

    # Clustering
    clu_res = run_automl_training(
        reg_df,
        {
            "task_type": "clustering",
            "target_column": None,
            "metric": "silhouette",
            "excluded_columns": [],
        },
        tmp_path / "clu_models",
    )
    assert len(clu_res["leaderboard"]) >= 3
    assert clu_res["best_model"]["primary_metric"] == "silhouette"
    assert len(clu_res["elbow_k_values"]) == 3
    assert len(set(clu_res["elbow_k_values"])) == 3
    assert len(clu_res["elbow_curve"]) >= 5
    # Verify K-Means silhouette score was computed for each elbow-selected k
    km_keys = {m["key"] for m in clu_res["leaderboard"] if m["key"].startswith("kmeans_")}
    for k in clu_res["elbow_k_values"]:
        assert f"kmeans_{k}" in km_keys


def test_fastapi_automl_frame_train_and_model_download(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path / "automl_api"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    from app.core.config import get_settings

    get_settings.cache_clear()

    df = _make_churn_df()
    client = TestClient(app)

    upload = client.post(
        "/runs",
        files={"file": ("churn.csv", df.to_csv(index=False).encode("utf-8"), "text/csv")},
    )
    assert upload.status_code == 200
    run_id = upload.json()["run_id"]

    frame = client.post(f"/runs/{run_id}/automl/frame", json={"goal": "Predict churn"})
    assert frame.status_code == 200
    ml_spec = frame.json()["ml_spec"]
    assert ml_spec["task_type"] == "binary_cls"
    assert ml_spec["target_column"] == "churn"

    # Train using 3 folds for fast CI
    ml_spec["cv_folds"] = 3
    ml_spec = approve_ml(client, run_id, ml_spec)
    train = client.post(f"/runs/{run_id}/automl/train", json={"ml_spec": {**ml_spec, "confirmed": True}})
    assert train.status_code == 200
    payload = train.json()
    winner_key = payload["results"]["best_model"]["key"]
    assert len(payload["results"]["leaderboard"]) >= 6
    assert payload["explanation"]["winner_rationale"]

    dl = client.get(f"/runs/{run_id}/automl/models/{winner_key}/download")
    assert dl.status_code == 200
    assert len(dl.content) > 100


def test_automl_train_stream_sse_emits_live_events(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path / "automl_stream"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    from app.core.config import get_settings

    get_settings.cache_clear()

    df = _make_churn_df()
    client = TestClient(app)

    upload = client.post(
        "/runs",
        files={"file": ("churn.csv", df.to_csv(index=False).encode("utf-8"), "text/csv")},
    )
    run_id = upload.json()["run_id"]
    spec = {
        "goal": "Predict churn",
        "task_type": "binary_cls",
        "target_column": "churn",
        "metric": "f1",
        "cv_folds": 2,
        "speed_preset": "fast",
        "excluded_columns": ["customer_id"],
    }

    spec = approve_ml(client, run_id, spec)
    with client.stream("POST", f"/runs/{run_id}/automl/train-stream", json={"ml_spec": {**spec, "confirmed": True}}) as resp:
        assert resp.status_code == 200
        body = "".join(resp.iter_text())

    assert '"type": "start"' in body
    assert '"type": "fold_prep"' in body
    assert '"type": "model_started"' in body
    assert '"type": "model_done"' in body
    assert '"type": "complete"' in body
