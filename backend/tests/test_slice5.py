from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from tests.helpers import TestClient, approve as approve_ml

from app.api.main import app
from app.tools.tuning import run_optuna_tuning_and_explain


def _make_imbalanced_cls_df() -> pd.DataFrame:
    rng = np.random.default_rng(12)
    n = 120
    x1 = rng.normal(0, 1, size=n)
    x2 = rng.normal(5, 2, size=n)
    cat = rng.choice(["A", "B", "C"], size=n)
    logit = 1.6 * x1 - 0.3 * x2 + np.where(cat == "A", 0.8, -0.5) - 0.4
    prob = 1 / (1 + np.exp(-logit))
    y = np.where(rng.uniform(size=n) < prob, "Yes", "No")
    return pd.DataFrame({"x1": x1, "x2": x2, "cat": cat, "target": y})


def test_optuna_tuning_and_explainability_tool(tmp_path: Path):
    df = _make_imbalanced_cls_df()
    spec = {
        "goal": "Predict target",
        "task_type": "binary_cls",
        "target_column": "target",
        "metric": "f1",
        "cv_folds": 3,
        "excluded_columns": [],
    }

    res = run_optuna_tuning_and_explain(
        df=df,
        ml_spec=spec,
        model_key="logistic_regression",
        run_id="tune_test",
        run_dir=tmp_path,
        n_trials=6,
        allow_class_weight=True,
        baseline_score=0.55,
    )

    assert res["n_trials_completed"] == 6
    assert res["refit_total_rows"] == len(df)
    assert res["tuned_cv_score"] is not None
    assert len(res["feature_importance"]) == 3
    assert Path(res["tuned_model_path"]).exists()
    assert Path(res["predict_script_path"]).exists()

    # Verify saved joblib bundle loads cleanly
    bundle = joblib.load(res["tuned_model_path"])
    assert "pipeline" in bundle and "label_encoder" in bundle


def test_fastapi_tune_and_artifact_downloads(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path / "slice5_api"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    from app.core.config import get_settings

    get_settings.cache_clear()

    df = _make_imbalanced_cls_df()
    client = TestClient(app)

    upload = client.post(
        "/runs",
        files={"file": ("data.csv", df.to_csv(index=False).encode("utf-8"), "text/csv")},
    )
    run_id = upload.json()["run_id"]

    spec = {
        "goal": "Predict target",
        "task_type": "binary_cls",
        "target_column": "target",
        "metric": "f1",
        "cv_folds": 3,
        "excluded_columns": [],
    }

    spec = approve_ml(client, run_id, spec)
    from app.orchestrator.graph import get_orchestrator
    from app.core.artifacts import ArtifactStore
    graph = get_orchestrator()
    config = {"configurable": {"thread_id": run_id}}
    state = graph.get_state(config).values
    paths = dict(state["artifact_paths"])
    paths["leaderboard"] = ArtifactStore().save_json(run_id, "leaderboard.json",
        {"results": {"leaderboard": [{"key": "decision_tree_cls", "cv_score": 0.5}]}})
    graph.update_state(config, {"artifact_paths": paths})
    tune_resp = client.post(
        f"/runs/{run_id}/automl/tune",
        json={
            "model_key": "decision_tree_cls",
            "n_trials": 5,
            "allow_class_weight": True,
            "baseline_score": 0.5,
            "ml_spec": spec,
        },
    )
    assert tune_resp.status_code == 200
    payload = tune_resp.json()
    assert payload["results"]["n_trials_completed"] == 5
    assert len(payload["results"]["feature_importance"]) == 3
    assert payload["insight"]["improvement_analysis"]

    model_dl = client.get(f"/runs/{run_id}/automl/tuned-model/download")
    assert model_dl.status_code == 200
    assert len(model_dl.content) > 100

    script_dl = client.get(f"/runs/{run_id}/automl/predict-script/download")
    assert script_dl.status_code == 200
    assert "tuned_model.joblib" in script_dl.text


def test_optuna_clustering_tuning_and_feature_separation(tmp_path: Path):
    rng = np.random.default_rng(99)
    # 3 distinct synthetic clusters
    c1 = rng.normal([0, 0], 0.5, size=(40, 2))
    c2 = rng.normal([6, 6], 0.5, size=(40, 2))
    c3 = rng.normal([0, 6], 0.5, size=(40, 2))
    arr = np.vstack([c1, c2, c3])
    df = pd.DataFrame({"feat_a": arr[:, 0], "feat_b": arr[:, 1]})

    spec = {
        "goal": "Segment data into natural clusters",
        "task_type": "clustering",
        "target_column": None,
        "metric": "silhouette",
        "cv_folds": 3,
        "excluded_columns": [],
    }
    res = run_optuna_tuning_and_explain(
        df=df,
        ml_spec=spec,
        model_key="kmeans_3",
        run_id="cluster_tune_test",
        run_dir=tmp_path,
        n_trials=6,
        allow_class_weight=False,
        baseline_score=0.5,
    )
    assert res["task_type"] == "clustering"
    assert res["tuned_cv_score"] > 0.6
    assert "n_clusters" in res["best_params"]
    assert len(res["feature_importance"]) == 2
    assert len(res["cluster_sizes"]) >= 2
    assert Path(res["tuned_model_path"]).exists()
    assert Path(res["predict_script_path"]).exists()
