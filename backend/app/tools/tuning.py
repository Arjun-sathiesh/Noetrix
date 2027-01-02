"""Deterministic Optuna Hyperparameter Tuning, Explainability & Inference Script (Agent 8 tool)."""

from __future__ import annotations

import math
import time
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import optuna
import pandas as pd
from sklearn.base import clone
from sklearn.inspection import permutation_importance
from sklearn.model_selection import KFold, StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder
from threadpoolctl import threadpool_limits

from app.ml_registry import get_models_for_task
from app.tools.automl import (
    _build_preprocessor,
    _compute_metrics,
    _prepare_features,
    _safe_float,
    _scoring_config,
)

optuna.logging.set_verbosity(optuna.logging.WARNING)


def _suggest_params(
    trial: optuna.Trial,
    model_key: str,
    task_type: str,
    allow_class_weight: bool,
) -> dict[str, Any]:
    """Curated, practical hyperparameter search spaces for each registry model."""
    is_cls = task_type in {"binary_cls", "multiclass_cls"}
    params: dict[str, Any] = {}

    if model_key in {"gradient_boosting_cls", "gradient_boosting_reg"}:
        params = {
            "learning_rate": trial.suggest_float("learning_rate", 0.02, 0.25, log=True),
            "max_iter": trial.suggest_int("max_iter", 40, 180, step=20),
            "max_depth": trial.suggest_int("max_depth", 3, 10),
            "min_samples_leaf": trial.suggest_int("min_samples_leaf", 10, 80),
            "l2_regularization": trial.suggest_float("l2_regularization", 1e-3, 10.0, log=True),
            "early_stopping": True,
            "random_state": 42,
        }
        if is_cls and allow_class_weight:
            params["class_weight"] = trial.suggest_categorical("class_weight", ["balanced", None])
    elif model_key in {"random_forest_cls", "random_forest_reg"}:
        params = {
            "n_estimators": trial.suggest_int("n_estimators", 60, 180, step=20),
            "max_depth": trial.suggest_int("max_depth", 4, 18),
            "min_samples_leaf": trial.suggest_int("min_samples_leaf", 1, 16),
            "random_state": 42,
            "n_jobs": 1,
        }
        if is_cls and allow_class_weight:
            params["class_weight"] = trial.suggest_categorical("class_weight", ["balanced", None])
    elif model_key in {"extra_trees_cls", "extra_trees_reg"}:
        params = {
            "n_estimators": trial.suggest_int("n_estimators", 60, 180, step=20),
            "max_depth": trial.suggest_int("max_depth", 4, 18),
            "min_samples_leaf": trial.suggest_int("min_samples_leaf", 1, 16),
            "random_state": 42,
            "n_jobs": 1,
        }
        if is_cls and allow_class_weight:
            params["class_weight"] = trial.suggest_categorical("class_weight", ["balanced", None])
    elif model_key == "logistic_regression":
        params = {
            "C": trial.suggest_float("C", 1e-3, 20.0, log=True),
            "max_iter": 300,
            "random_state": 42,
        }
        if allow_class_weight:
            params["class_weight"] = trial.suggest_categorical("class_weight", ["balanced", None])
    elif model_key in {"decision_tree_cls", "decision_tree_reg"}:
        params = {
            "max_depth": trial.suggest_int("max_depth", 2, 16),
            "min_samples_leaf": trial.suggest_int("min_samples_leaf", 1, 30),
            "random_state": 42,
        }
        if is_cls and allow_class_weight:
            params["class_weight"] = trial.suggest_categorical("class_weight", ["balanced", None])
    elif model_key == "adaboost_cls":
        params = {
            "n_estimators": trial.suggest_int("n_estimators", 30, 140, step=10),
            "learning_rate": trial.suggest_float("learning_rate", 0.05, 1.5, log=True),
            "random_state": 42,
        }
    elif model_key in {"knn_cls", "knn_reg"}:
        params = {
            "n_neighbors": trial.suggest_int("n_neighbors", 3, 25),
            "weights": trial.suggest_categorical("weights", ["uniform", "distance"]),
        }
    elif model_key in {"ridge", "lasso"}:
        params = {
            "alpha": trial.suggest_float("alpha", 1e-3, 50.0, log=True),
            "random_state": 42,
        }
    elif model_key == "elasticnet":
        params = {
            "alpha": trial.suggest_float("alpha", 1e-3, 20.0, log=True),
            "l1_ratio": trial.suggest_float("l1_ratio", 0.1, 0.9),
            "max_iter": 2500,
            "random_state": 42,
        }
    elif model_key in {"svc", "svr"}:
        params = {
            "C": trial.suggest_float("C", 0.1, 20.0, log=True),
        }
        if model_key == "svc":
            params["probability"] = True
            params["random_state"] = 42
            if allow_class_weight:
                params["class_weight"] = trial.suggest_categorical("class_weight", ["balanced", None])
    elif model_key in {"xgboost_cls", "xgboost_reg"}:
        params = {
            "n_estimators": trial.suggest_int("n_estimators", 60, 220, step=20),
            "max_depth": trial.suggest_int("max_depth", 3, 9),
            "learning_rate": trial.suggest_float("learning_rate", 0.02, 0.25, log=True),
            "subsample": trial.suggest_float("subsample", 0.6, 1.0),
            "colsample_bytree": trial.suggest_float("colsample_bytree", 0.6, 1.0),
            "reg_lambda": trial.suggest_float("reg_lambda", 1e-3, 10.0, log=True),
            "random_state": 42,
            "n_jobs": 1,
        }
        if model_key == "xgboost_cls":
            params["eval_metric"] = "logloss"
    elif model_key in {"lightgbm_cls", "lightgbm_reg"}:
        params = {
            "n_estimators": trial.suggest_int("n_estimators", 60, 220, step=20),
            "num_leaves": trial.suggest_int("num_leaves", 15, 63),
            "learning_rate": trial.suggest_float("learning_rate", 0.02, 0.25, log=True),
            "subsample": trial.suggest_float("subsample", 0.6, 1.0),
            "colsample_bytree": trial.suggest_float("colsample_bytree", 0.6, 1.0),
            "reg_lambda": trial.suggest_float("reg_lambda", 1e-3, 10.0, log=True),
            "random_state": 42,
            "n_jobs": 1,
            "verbose": -1,
        }
        if model_key == "lightgbm_cls" and allow_class_weight:
            params["class_weight"] = trial.suggest_categorical("class_weight", ["balanced", None])
    if model_key.startswith("kmeans"):
        return {
            "n_clusters": trial.suggest_int("n_clusters", 2, 12),
            "init": trial.suggest_categorical("init", ["k-means++", "random"]),
            "n_init": 10,
            "random_state": 42,
        }
    if model_key.startswith("gmm"):
        return {
            "n_components": trial.suggest_int("n_components", 2, 12),
            "covariance_type": trial.suggest_categorical(
                "covariance_type", ["full", "tied", "diag", "spherical"]
            ),
            "random_state": 42,
        }
    if model_key.startswith("agglomerative"):
        return {
            "n_clusters": trial.suggest_int("n_clusters", 2, 12),
            "linkage": trial.suggest_categorical("linkage", ["ward", "complete", "average"]),
        }
    if model_key == "dbscan":
        return {
            "eps": trial.suggest_float("eps", 0.2, 2.5, log=True),
            "min_samples": trial.suggest_int("min_samples", 3, 20),
        }
    return params


def _generate_predict_script(
    model_name: str,
    task_type: str,
    target_col: str | None,
    excluded_cols: list[str],
    run_id: str,
) -> str:
    return f'''"""Ready-to-run inference script generated by Noetrix (run_id: {run_id}).

Model: {model_name}
Task:  {task_type}
Target (dropped automatically if present in input CSV): {target_col!r}

Usage:
    python predict.py path/to/new_data.csv predictions.csv
"""

import sys
from pathlib import Path
import joblib
import pandas as pd

MODEL_PATH = Path(__file__).parent / "tuned_model.joblib"
TARGET_COL = {target_col!r}
EXCLUDED_COLS = {excluded_cols!r}


def prepare_input(df: pd.DataFrame) -> pd.DataFrame:
    work = df.copy()
    if TARGET_COL and TARGET_COL in work.columns:
        work = work.drop(columns=[TARGET_COL])
    drop_cols = [c for c in EXCLUDED_COLS if c in work.columns]
    if drop_cols:
        work = work.drop(columns=drop_cols)
    for col in list(work.columns):
        if pd.api.types.is_datetime64_any_dtype(work[col]):
            dt = pd.to_datetime(work[col], errors="coerce")
            work[f"{{col}}_year"] = dt.dt.year
            work[f"{{col}}_month"] = dt.dt.month
            work[f"{{col}}_dayofweek"] = dt.dt.dayofweek
            work = work.drop(columns=[col])
    return work


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python predict.py <input.csv> [output.csv]")
        sys.exit(1)

    in_path = Path(sys.argv[1])
    out_path = Path(sys.argv[2]) if len(sys.argv) >= 3 else in_path.with_name(f"{{in_path.stem}}_predictions.csv")

    bundle = joblib.load(MODEL_PATH)
    pipeline = bundle["pipeline"]
    label_encoder = bundle.get("label_encoder")

    raw_df = pd.read_csv(in_path)
    X = prepare_input(raw_df)

    preds = pipeline.predict(X)
    if label_encoder is not None:
        preds = label_encoder.inverse_transform(preds)

    result = raw_df.copy()
    result["prediction"] = preds
    def spreadsheet_safe(value):
        if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
            return "'" + value
        return value
    result = result.map(spreadsheet_safe)
    result.columns = [spreadsheet_safe(str(column)) for column in result.columns]
    result.to_csv(out_path, index=False)
    print(f"Saved {{len(result):,}} predictions to {{out_path}}")


if __name__ == "__main__":
    main()
'''


def _compute_feature_importance(
    pipeline: Pipeline,
    X_eval: pd.DataFrame,
    y_eval: np.ndarray,
    scoring_key: str,
    task_type: str,
) -> tuple[str, list[dict[str, Any]]]:
    """
    Compute human-readable column-level feature importances using permutation importance
    on original input columns (fast, model-agnostic, no cryptic one-hot names).
    """
    eval_sample = X_eval.sample(n=min(1500, len(X_eval)), random_state=42)
    y_sample = y_eval[X_eval.index.get_indexer(eval_sample.index)]

    sklearn_scoring = {
        "f1": "f1",
        "f1_macro": "f1_macro",
        "accuracy": "accuracy",
        "roc_auc": "roc_auc",
        "precision": "precision",
        "recall": "recall",
        "r2": "r2",
        "rmse": "neg_root_mean_squared_error",
        "mae": "neg_mean_absolute_error",
    }.get(scoring_key, "accuracy" if "cls" in task_type else "r2")

    with threadpool_limits(limits=1):
        perm = permutation_importance(
            pipeline,
            eval_sample,
            y_sample,
            scoring=sklearn_scoring,
            n_repeats=5,
            random_state=42,
            n_jobs=1,
        )

    items: list[dict[str, Any]] = []
    for col, mean_imp, std_imp in zip(
        eval_sample.columns, perm.importances_mean, perm.importances_std
    ):
        val = _safe_float(mean_imp, 5)
        std = _safe_float(std_imp, 5)
        if val is None:
            continue
        items.append(
            {
                "feature": str(col),
                "importance": val,
                "std": std or 0.0,
            }
        )

    items.sort(key=lambda x: x["importance"], reverse=True)
    return "permutation_importance", items[:15]


def _build_clustering_estimator(model_key: str, params: dict[str, Any]):
    from sklearn.cluster import AgglomerativeClustering, DBSCAN, KMeans
    from sklearn.mixture import GaussianMixture

    if model_key.startswith("kmeans"):
        return KMeans(**params), "K-Means"
    if model_key.startswith("gmm"):
        return GaussianMixture(**params), "Gaussian Mixture"
    if model_key.startswith("agglomerative"):
        return AgglomerativeClustering(**params), "Agglomerative"
    if model_key == "dbscan":
        return DBSCAN(**params), "DBSCAN"
    raise ValueError(f"Unsupported clustering model key: {model_key!r}")


def _cluster_feature_separation(
    X_raw: pd.DataFrame, labels: np.ndarray
) -> list[dict[str, Any]]:
    """
    Compute unsupervised feature separation (eta-squared: between-cluster / total variance)
    so users see which original features best distinguish the discovered clusters.
    """
    items: list[dict[str, Any]] = []
    uniq = [c for c in np.unique(labels) if c != -1]
    if len(uniq) < 2:
        return items

    for col in X_raw.columns:
        if not pd.api.types.is_numeric_dtype(X_raw[col]) or pd.api.types.is_bool_dtype(X_raw[col]):
            continue
        vals = pd.to_numeric(X_raw[col], errors="coerce").to_numpy()
        valid = ~np.isnan(vals) & ~np.isinf(vals) & (labels != -1)
        if valid.sum() < 6:
            continue
        v = vals[valid]
        lbl = labels[valid]
        grand_mean = float(np.mean(v))
        ss_total = float(np.sum((v - grand_mean) ** 2))
        if ss_total <= 0:
            continue
        ss_between = 0.0
        for c in uniq:
            mask = lbl == c
            if mask.sum() == 0:
                continue
            ss_between += float(mask.sum()) * (float(np.mean(v[mask])) - grand_mean) ** 2
        eta2 = _safe_float(ss_between / ss_total, 4)
        if eta2 is not None:
            items.append({"feature": str(col), "importance": eta2, "std": 0.0})

    items.sort(key=lambda x: x["importance"], reverse=True)
    return items[:15]


def _run_clustering_tuning(
    df: pd.DataFrame,
    ml_spec: dict[str, Any],
    model_key: str,
    run_id: str,
    run_dir: Path,
    n_trials: int,
    baseline_score: float | None,
) -> dict[str, Any]:
    from sklearn.metrics import davies_bouldin_score, silhouette_score

    excluded = list(ml_spec.get("excluded_columns") or [])
    full_work = df.drop_duplicates().copy()
    total_rows = int(len(full_work))
    if total_rows < 10:
        raise ValueError("Clustering tuning requires at least 10 rows.")

    work = full_work.sample(n=min(total_rows, 8000), random_state=42) if total_rows > 8000 else full_work
    X_work = _prepare_features(work, excluded)
    preprocessor, _, _ = _build_preprocessor(X_work)
    X_mat = preprocessor.fit_transform(X_work)

    # Fast subsample for Optuna search on wide/large datasets
    if X_mat.shape[0] > 2500:
        rng = np.random.default_rng(42)
        idx_sub = rng.choice(X_mat.shape[0], size=2500, replace=False)
        X_search = X_mat[idx_sub]
    else:
        X_search = X_mat

    started = time.perf_counter()
    trial_history: list[dict[str, Any]] = []
    _, display_name = _build_clustering_estimator(model_key, _dummy_cluster_params(model_key))

    def objective(trial: optuna.Trial) -> float:
        params = _suggest_params(trial, model_key, "clustering", False)
        with threadpool_limits(limits=1):
            est, _ = _build_clustering_estimator(model_key, params)
            labels = est.fit_predict(X_search)
        uniq = set(labels) - {-1}
        if len(uniq) < 2 or len(uniq) >= len(X_search) - 1:
            raise optuna.TrialPruned()
        sil = float(silhouette_score(X_search, labels))
        if math.isnan(sil) or math.isinf(sil):
            raise optuna.TrialPruned()
        trial_history.append(
            {
                "trial": trial.number + 1,
                "score": _safe_float(sil),
                "params": {
                    k: (v if isinstance(v, (int, float, str, bool)) or v is None else str(v))
                    for k, v in params.items()
                    if k not in {"random_state", "n_init"}
                },
            }
        )
        return sil

    study = optuna.create_study(
        direction="maximize",
        sampler=optuna.samplers.TPESampler(seed=42),
    )
    study.optimize(objective, n_trials=n_trials, show_progress_bar=False)

    completed_trials = [t for t in study.trials if t.state == optuna.trial.TrialState.COMPLETE]
    if not completed_trials:
        raise ValueError("All Optuna clustering trials produced fewer than 2 valid clusters.")

    best_params = dict(study.best_params)
    if model_key.startswith("kmeans"):
        best_params.update({"n_init": 10, "random_state": 42})
    elif model_key.startswith("gmm"):
        best_params.update({"random_state": 42})

    best_est, display_name = _build_clustering_estimator(model_key, best_params)
    with threadpool_limits(limits=1):
        final_labels = best_est.fit_predict(X_mat)

    tuned_sil = _safe_float(silhouette_score(X_mat, final_labels))
    tuned_db = _safe_float(davies_bouldin_score(X_mat, final_labels))

    unique_lbls, counts = np.unique(final_labels, return_counts=True)
    cluster_sizes = {
        ("Noise" if int(c) == -1 else f"Cluster {int(c)}"): int(cnt)
        for c, cnt in zip(unique_lbls, counts)
    }

    run_dir.mkdir(parents=True, exist_ok=True)
    tuned_model_path = run_dir / "tuned_model.joblib"
    pipe = Pipeline([("preprocessor", preprocessor), ("model", best_est)])
    joblib.dump(
        {"pipeline": pipe, "label_encoder": None, "task_type": "clustering"},
        tuned_model_path,
    )

    top_features = _cluster_feature_separation(X_work, final_labels)
    script_text = _generate_predict_script(
        model_name=display_name,
        task_type="clustering",
        target_col=None,
        excluded_cols=excluded,
        run_id=run_id,
    )
    predict_path = run_dir / "predict.py"
    predict_path.write_text(script_text, encoding="utf-8")

    delta: float | None = None
    improved = False
    if baseline_score is not None and tuned_sil is not None:
        raw_delta = tuned_sil - baseline_score
        delta = round(raw_delta, 4)
        improved = raw_delta > 0

    clean_best = {
        k: (v if isinstance(v, (int, float, str, bool)) or v is None else str(v))
        for k, v in study.best_params.items()
    }

    return {
        "model_key": model_key,
        "model_name": display_name,
        "task_type": "clustering",
        "primary_metric": "silhouette",
        "higher_is_better": True,
        "n_trials_completed": len(completed_trials),
        "cv_folds_used": 1,
        "tune_rows": int(X_search.shape[0]),
        "refit_total_rows": int(len(X_work)),
        "baseline_score": _safe_float(baseline_score),
        "tuned_cv_score": tuned_sil,
        "tuned_train_score": tuned_sil,
        "davies_bouldin": tuned_db,
        "cluster_sizes": cluster_sizes,
        "score_delta": delta,
        "improved": improved,
        "best_params": clean_best,
        "class_weight_selected": None,
        "trial_history": trial_history,
        "explainability_method": "cluster_eta_squared",
        "feature_importance": top_features,
        "duration_ms": round((time.perf_counter() - started) * 1000, 1),
        "tuned_model_path": str(tuned_model_path),
        "predict_script_path": str(predict_path),
    }


def _dummy_cluster_params(model_key: str) -> dict[str, Any]:
    if model_key.startswith("kmeans"):
        return {"n_clusters": 3, "random_state": 42}
    if model_key.startswith("gmm"):
        return {"n_components": 3, "random_state": 42}
    if model_key.startswith("agglomerative"):
        return {"n_clusters": 3}
    return {"eps": 0.9, "min_samples": 5}


def run_optuna_tuning_and_explain(
    df: pd.DataFrame,
    ml_spec: dict[str, Any],
    model_key: str,
    run_id: str,
    run_dir: Path,
    n_trials: int = 12,
    allow_class_weight: bool = True,
    baseline_score: float | None = None,
) -> dict[str, Any]:
    """
    Tune the selected model with Optuna using leak-free cached CV folds (or Silhouette
    score for clustering), refit, compute feature importances, and emit predict.py.
    """
    task_type = ml_spec["task_type"]
    n_trials = max(4, min(int(n_trials), 40))

    if task_type == "clustering":
        return _run_clustering_tuning(
            df=df,
            ml_spec=ml_spec,
            model_key=model_key,
            run_id=run_id,
            run_dir=run_dir,
            n_trials=n_trials,
            baseline_score=baseline_score,
        )

    target_col = ml_spec.get("target_column")
    excluded = list(ml_spec.get("excluded_columns") or [])
    primary_metric = str(ml_spec.get("metric") or "")
    n_trials = max(4, min(int(n_trials), 40))

    specs = get_models_for_task(task_type)
    model_spec = next((s for s in specs if s.key == model_key), None)
    if model_spec is None:
        raise ValueError(f"Model {model_key!r} not found for task {task_type!r}.")

    full_work = df.drop_duplicates().copy()
    if not target_col or target_col not in full_work.columns:
        raise ValueError(f"Target column {target_col!r} not found.")
    full_work = full_work[full_work[target_col].notna()].copy()
    total_rows = int(len(full_work))
    if total_rows < 12:
        raise ValueError("Tuning requires at least 12 rows with non-null target.")

    # Fast Optuna search sample (up to 6,000 rows), final tuned winner refits on 100% of rows!
    tune_work = full_work.sample(n=6000, random_state=42) if total_rows > 6000 else full_work
    X_tune = _prepare_features(tune_work.drop(columns=[target_col]), excluded)
    preprocessor, _, _ = _build_preprocessor(X_tune)

    label_encoder: LabelEncoder | None = None
    if task_type in {"binary_cls", "multiclass_cls"}:
        label_encoder = LabelEncoder()
        label_encoder.fit(full_work[target_col].astype(str))
        y_tune = label_encoder.transform(tune_work[target_col].astype(str))
        class_counts = pd.Series(y_tune).value_counts()
        if len(class_counts) < 2:
            raise ValueError("Target column has fewer than 2 classes.")
        n_folds = max(2, min(3, int(class_counts.min())))
        cv = StratifiedKFold(n_splits=n_folds, shuffle=True, random_state=42)
    else:
        y_num = pd.to_numeric(tune_work[target_col], errors="coerce").replace([np.inf, -np.inf], np.nan)
        mask = y_num.notna()
        X_tune = X_tune.loc[mask].copy()
        y_tune = y_num.loc[mask].to_numpy()
        n_folds = max(2, min(3, len(X_tune) // 3))
        cv = KFold(n_splits=n_folds, shuffle=True, random_state=42)

    _, sort_key, higher_is_better = _scoring_config(task_type, primary_metric)

    # Precompute leak-free CV folds ONCE for all Optuna trials
    fold_cache: list[tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]] = []
    for tr_idx, va_idx in cv.split(X_tune, y_tune):
        f_pre = clone(preprocessor)
        X_tr_m = f_pre.fit_transform(X_tune.iloc[tr_idx])
        X_va_m = f_pre.transform(X_tune.iloc[va_idx])
        fold_cache.append((X_tr_m, y_tune[tr_idx], X_va_m, y_tune[va_idx]))

    started = time.perf_counter()
    trial_history: list[dict[str, Any]] = []

    def objective(trial: optuna.Trial) -> float:
        params = _suggest_params(trial, model_key, task_type, allow_class_weight)
        scores: list[float] = []
        with threadpool_limits(limits=1):
            for X_tr_m, y_tr, X_va_m, y_va in fold_cache:
                est = model_spec.build(params)
                est.fit(X_tr_m, y_tr)
                m = _compute_metrics(task_type, est, X_va_m, y_va)
                scores.append(m.get(sort_key, float("nan")))
        val = float(np.nanmean(scores))
        if math.isnan(val) or math.isinf(val):
            raise optuna.TrialPruned()
        trial_history.append(
            {
                "trial": trial.number + 1,
                "score": _safe_float(val),
                "params": {
                    k: (v if isinstance(v, (int, float, str, bool)) or v is None else str(v))
                    for k, v in params.items()
                    if k not in {"random_state", "n_jobs", "early_stopping"}
                },
            }
        )
        return val

    study = optuna.create_study(
        direction="maximize" if higher_is_better else "minimize",
        sampler=optuna.samplers.TPESampler(seed=42),
    )
    study.optimize(objective, n_trials=n_trials, show_progress_bar=False)

    best_params_raw = _suggest_params(
        study.best_trial, model_key, task_type, allow_class_weight
    )
    # Use exact best_params merged onto defaults
    merged_best_params = {**model_spec.default_params, **study.best_params}
    if "random_state" in model_spec.default_params:
        merged_best_params["random_state"] = 42
    if "n_jobs" in model_spec.default_params:
        merged_best_params["n_jobs"] = 1
    if model_key in {"gradient_boosting_cls", "gradient_boosting_reg"}:
        merged_best_params["early_stopping"] = True
    if model_key == "svc":
        merged_best_params["probability"] = True

    tuned_cv_score = _safe_float(study.best_value)

    # Evaluate tuned model on CV folds to capture train/val gap honestly
    tuned_train_scores: list[float] = []
    with threadpool_limits(limits=1):
        for X_tr_m, y_tr, _, _ in fold_cache:
            est = model_spec.build(merged_best_params)
            est.fit(X_tr_m, y_tr)
            tr_m = _compute_metrics(task_type, est, X_tr_m, y_tr)
            tuned_train_scores.append(tr_m.get(sort_key, float("nan")))
    tuned_train_score = _safe_float(float(np.nanmean(tuned_train_scores)))

    # Refit final tuned pipeline on 100% of rows!
    X_all = _prepare_features(full_work.drop(columns=[target_col]), excluded)
    if task_type in {"binary_cls", "multiclass_cls"} and label_encoder is not None:
        y_all = label_encoder.transform(full_work[target_col].astype(str))
    else:
        y_all_num = pd.to_numeric(full_work[target_col], errors="coerce").replace([np.inf, -np.inf], np.nan)
        mask = y_all_num.notna()
        X_all = X_all.loc[mask].copy()
        y_all = y_all_num.loc[mask].to_numpy()

    full_pre, _, _ = _build_preprocessor(X_all)
    tuned_pipe = Pipeline([("preprocessor", full_pre), ("model", model_spec.build(merged_best_params))])
    with threadpool_limits(limits=1):
        tuned_pipe.fit(X_all, y_all)

    # Save tuned_model.joblib
    run_dir.mkdir(parents=True, exist_ok=True)
    tuned_model_path = run_dir / "tuned_model.joblib"
    joblib.dump(
        {"pipeline": tuned_pipe, "label_encoder": label_encoder, "task_type": task_type},
        tuned_model_path,
    )

    # Compute readable feature importance on the tuning subset
    imp_method, top_features = _compute_feature_importance(
        tuned_pipe, X_tune, y_tune, sort_key, task_type
    )

    # Save ready-to-run predict.py
    script_text = _generate_predict_script(
        model_name=model_spec.name,
        task_type=task_type,
        target_col=target_col,
        excluded_cols=excluded,
        run_id=run_id,
    )
    predict_path = run_dir / "predict.py"
    predict_path.write_text(script_text, encoding="utf-8")

    # Compute delta vs baseline
    delta: float | None = None
    improved = False
    if baseline_score is not None and tuned_cv_score is not None:
        raw_delta = tuned_cv_score - baseline_score
        delta = round(raw_delta, 4)
        improved = raw_delta > 0 if higher_is_better else raw_delta < 0

    clean_best_params = {
        k: (v if isinstance(v, (int, float, str, bool)) or v is None else str(v))
        for k, v in study.best_params.items()
    }
    used_class_weight = (
        clean_best_params.get("class_weight")
        if "class_weight" in best_params_raw
        else None
    )

    return {
        "model_key": model_key,
        "model_name": model_spec.name,
        "task_type": task_type,
        "primary_metric": sort_key,
        "higher_is_better": higher_is_better,
        "n_trials_completed": len(study.trials),
        "cv_folds_used": n_folds,
        "tune_rows": int(len(X_tune)),
        "refit_total_rows": int(len(X_all)),
        "baseline_score": _safe_float(baseline_score),
        "tuned_cv_score": tuned_cv_score,
        "tuned_train_score": tuned_train_score,
        "score_delta": delta,
        "improved": improved,
        "best_params": clean_best_params,
        "class_weight_selected": used_class_weight,
        "trial_history": trial_history,
        "explainability_method": imp_method,
        "feature_importance": top_features,
        "duration_ms": round((time.perf_counter() - started) * 1000, 1),
        "tuned_model_path": str(tuned_model_path),
        "predict_script_path": str(predict_path),
    }
