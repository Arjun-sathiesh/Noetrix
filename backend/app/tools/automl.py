"""Anti-leakage deterministic AutoML training & evaluation engine (Agent 7 tool)."""

from __future__ import annotations

import math
import time
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.metrics import davies_bouldin_score, silhouette_score
from sklearn.model_selection import KFold, StratifiedKFold, cross_validate
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder, OneHotEncoder, StandardScaler
from threadpoolctl import threadpool_limits

from app.ml_registry import get_models_for_task


def _safe_float(value: Any, decimals: int = 4) -> float | None:
    if value is None:
        return None
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return round(f, decimals)


def _split_feature_types(X: pd.DataFrame) -> tuple[list[str], list[str]]:
    num_cols: list[str] = []
    cat_cols: list[str] = []
    for col in X.columns:
        s = X[col]
        if pd.api.types.is_bool_dtype(s):
            cat_cols.append(col)
        elif pd.api.types.is_numeric_dtype(s):
            num_cols.append(col)
        elif pd.api.types.is_datetime64_any_dtype(s):
            continue  # handled separately before splitting
        else:
            # Skip extreme free-text columns to avoid blowing up one-hot dimensionality
            n_uniq = int(s.dropna().nunique())
            if n_uniq == 0 or (len(X) >= 50 and n_uniq / max(len(X), 1) > 0.85):
                continue
            cat_cols.append(col)
    return num_cols, cat_cols


def _prepare_features(df: pd.DataFrame, excluded_cols: list[str]) -> pd.DataFrame:
    work = df.copy()
    drop_set = {c for c in excluded_cols if c in work.columns}
    if drop_set:
        work = work.drop(columns=list(drop_set))

    # Extract compact calendar signals from datetime columns
    for col in list(work.columns):
        if pd.api.types.is_datetime64_any_dtype(work[col]):
            dt = pd.to_datetime(work[col], errors="coerce")
            work[f"{col}_year"] = dt.dt.year
            work[f"{col}_month"] = dt.dt.month
            work[f"{col}_dayofweek"] = dt.dt.dayofweek
            work = work.drop(columns=[col])
        elif pd.api.types.is_numeric_dtype(work[col]):
            work[col] = work[col].replace([np.inf, -np.inf], np.nan)
    return work


def _build_preprocessor(X: pd.DataFrame) -> tuple[ColumnTransformer, list[str], list[str]]:
    num_cols, cat_cols = _split_feature_types(X)
    transformers = []
    if num_cols:
        num_pipe = Pipeline(
            [
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
            ]
        )
        transformers.append(("num", num_pipe, num_cols))
    if cat_cols:
        cat_pipe = Pipeline(
            [
                ("imputer", SimpleImputer(strategy="most_frequent")),
                (
                    "encoder",
                    OneHotEncoder(
                        handle_unknown="ignore",
                        max_categories=16,
                        sparse_output=False,
                    ),
                ),
            ]
        )
        transformers.append(("cat", cat_pipe, cat_cols))

    if not transformers:
        raise ValueError("No usable numeric or categorical features remain after exclusions.")

    return ColumnTransformer(transformers=transformers, remainder="drop"), num_cols, cat_cols


def _scoring_config(task_type: str, primary_metric: str) -> tuple[dict[str, str], str, bool]:
    """Return (sklearn_scoring_dict, sort_metric_key, higher_is_better)."""
    if task_type == "binary_cls":
        scoring = {
            "f1": "f1",
            "roc_auc": "roc_auc",
            "accuracy": "accuracy",
            "precision": "precision",
            "recall": "recall",
        }
        key = primary_metric if primary_metric in scoring else "f1"
        return scoring, key, True
    if task_type == "multiclass_cls":
        scoring = {
            "f1_macro": "f1_macro",
            "accuracy": "accuracy",
        }
        key = primary_metric if primary_metric in scoring else "f1_macro"
        return scoring, key, True
    if task_type == "regression":
        scoring = {
            "r2": "r2",
            "rmse": "neg_root_mean_squared_error",
            "mae": "neg_mean_absolute_error",
        }
        key = primary_metric if primary_metric in scoring else "rmse"
        return scoring, key, key == "r2"
    return {}, "silhouette", True


def run_automl_training(
    df: pd.DataFrame,
    ml_spec: dict[str, Any],
    models_dir: Path,
) -> dict[str, Any]:
    """
    Train all eligible models from the pluggable registry with strict anti-leakage CV.
    Every imputer, scaler, and encoder is fit ONLY inside each CV fold via sklearn Pipeline.
    """
    models_dir.mkdir(parents=True, exist_ok=True)
    task_type = ml_spec["task_type"]
    target_col = ml_spec.get("target_column")
    excluded = list(ml_spec.get("excluded_columns") or [])
    cv_folds = int(ml_spec.get("cv_folds") or 5)
    primary_metric = str(ml_spec.get("metric") or "")

    # Deduplicate raw rows cleanly if exact duplicates exist
    work = df.drop_duplicates().copy()

    # Cap massive datasets cleanly at 6k rows for fast interactive AutoML comparison
    sampled = False
    if len(work) > 6000:
        work = work.sample(n=6000, random_state=42)
        sampled = True

    specs = get_models_for_task(task_type)
    leaderboard: list[dict[str, Any]] = []
    skipped: list[dict[str, str]] = []

    if task_type == "clustering":
        X = _prepare_features(work, excluded)
        preprocessor, num_cols, cat_cols = _build_preprocessor(X)
        X_mat = preprocessor.fit_transform(X)
        if X_mat.shape[0] < 6:
            raise ValueError("Clustering requires at least 6 usable rows.")

        for spec in specs:
            if spec.max_rows and len(X) > spec.max_rows:
                skipped.append(
                    {"model": spec.name, "reason": f"Skipped on {len(X):,} rows (limit {spec.max_rows:,})."}
                )
                continue
            t0 = time.perf_counter()
            try:
                est = spec.build()
                labels = est.fit_predict(X_mat)
                uniq = set(labels) - {-1}
                if len(uniq) < 2:
                    skipped.append({"model": spec.name, "reason": "Produced fewer than 2 clusters."})
                    continue
                sil = _safe_float(silhouette_score(X_mat, labels))
                db = _safe_float(davies_bouldin_score(X_mat, labels))
                pipe = Pipeline([("preprocessor", preprocessor), ("model", est)])
                artifact_path = models_dir / f"{spec.key}.joblib"
                joblib.dump(pipe, artifact_path)
                leaderboard.append(
                    {
                        "key": spec.key,
                        "name": spec.name,
                        "family": spec.family,
                        "library": spec.library,
                        "primary_metric": "silhouette",
                        "cv_score": sil,
                        "train_score": sil,
                        "overfit_gap": 0.0,
                        "metrics": {
                            "silhouette": sil,
                            "davies_bouldin": db,
                            "n_clusters": len(uniq),
                        },
                        "fit_time_ms": round((time.perf_counter() - t0) * 1000, 1),
                        "overfitting_warning": False,
                        "artifact_file": f"{spec.key}.joblib",
                    }
                )
            except Exception as exc:
                skipped.append({"model": spec.name, "reason": str(exc)[:140]})

        leaderboard.sort(key=lambda r: r["cv_score"] if r["cv_score"] is not None else -999, reverse=True)
        return {
            "task_type": task_type,
            "target_column": None,
            "primary_metric": "silhouette",
            "higher_is_better": True,
            "rows_used": int(len(X)),
            "sampled_for_speed": sampled,
            "features_used": {"numeric": num_cols, "categorical": cat_cols},
            "best_model": leaderboard[0] if leaderboard else None,
            "leaderboard": leaderboard,
            "skipped_models": skipped,
        }

    # Supervised tasks (binary_cls, multiclass_cls, regression)
    if not target_col or target_col not in work.columns:
        raise ValueError(f"Target column {target_col!r} not found in dataset.")

    # Drop rows with missing target
    work = work[work[target_col].notna()].copy()
    if len(work) < 12:
        raise ValueError("Supervised AutoML requires at least 12 rows with non-null target.")

    y_raw = work[target_col]
    X = _prepare_features(work.drop(columns=[target_col]), excluded)
    preprocessor, num_cols, cat_cols = _build_preprocessor(X)

    label_encoder: LabelEncoder | None = None
    if task_type in {"binary_cls", "multiclass_cls"}:
        label_encoder = LabelEncoder()
        y = label_encoder.fit_transform(y_raw.astype(str))
        class_counts = pd.Series(y).value_counts()
        if len(class_counts) < 2:
            raise ValueError("Target column has fewer than 2 classes.")
        max_folds = max(2, min(cv_folds, int(class_counts.min())))
        cv = StratifiedKFold(n_splits=max_folds, shuffle=True, random_state=42)
    else:
        y_num = pd.to_numeric(y_raw, errors="coerce").replace([np.inf, -np.inf], np.nan)
        valid_mask = y_num.notna()
        X = X.loc[valid_mask].copy()
        y = y_num.loc[valid_mask].to_numpy()
        max_folds = max(2, min(cv_folds, len(X) // 3))
        cv = KFold(n_splits=max_folds, shuffle=True, random_state=42)

    scoring, sort_key, higher_is_better = _scoring_config(task_type, primary_metric)

    with threadpool_limits(limits=1):
        for spec in specs:
            if spec.max_rows and len(X) > spec.max_rows:
                skipped.append(
                    {"model": spec.name, "reason": f"Skipped on {len(X):,} rows (limit {spec.max_rows:,})."}
                )
                continue

            t0 = time.perf_counter()
            try:
                pipe = Pipeline([("preprocessor", preprocessor), ("model", spec.build())])
                cv_res = cross_validate(
                    pipe,
                    X,
                    y,
                    cv=cv,
                    scoring=scoring,
                    return_train_score=True,
                    n_jobs=1,
                )

                metrics: dict[str, float | None] = {}
                for m_name in scoring:
                    mean_test = float(np.nanmean(cv_res[f"test_{m_name}"]))
                    if m_name in {"rmse", "mae"}:
                        mean_test = -mean_test
                    metrics[m_name] = _safe_float(mean_test)

                raw_cv = float(np.nanmean(cv_res[f"test_{sort_key}"]))
                raw_train = float(np.nanmean(cv_res[f"train_{sort_key}"]))
                if sort_key in {"rmse", "mae"}:
                    cv_val = -raw_cv
                    train_val = -raw_train
                    gap = cv_val - train_val  # positive means worse val error
                    overfit_flag = gap > max(0.15 * abs(train_val), 1e-6)
                else:
                    cv_val = raw_cv
                    train_val = raw_train
                    gap = train_val - cv_val
                    overfit_flag = gap > 0.12

                # Fit final deployable pipeline on full data & persist with joblib
                pipe.fit(X, y)
                artifact_path = models_dir / f"{spec.key}.joblib"
                payload = {"pipeline": pipe, "label_encoder": label_encoder, "task_type": task_type}
                joblib.dump(payload, artifact_path)

                leaderboard.append(
                    {
                        "key": spec.key,
                        "name": spec.name,
                        "family": spec.family,
                        "library": spec.library,
                        "primary_metric": sort_key,
                        "cv_score": _safe_float(cv_val),
                        "train_score": _safe_float(train_val),
                        "overfit_gap": _safe_float(gap),
                        "metrics": metrics,
                        "fit_time_ms": round((time.perf_counter() - t0) * 1000, 1),
                        "overfitting_warning": bool(overfit_flag),
                        "artifact_file": f"{spec.key}.joblib",
                    }
                )
            except Exception as exc:
                skipped.append({"model": spec.name, "reason": str(exc)[:140]})

    leaderboard.sort(
        key=lambda r: (
            (r["cv_score"] if r["cv_score"] is not None else (-1e18 if higher_is_better else 1e18))
        ),
        reverse=higher_is_better,
    )

    return {
        "task_type": task_type,
        "target_column": target_col,
        "primary_metric": sort_key,
        "higher_is_better": higher_is_better,
        "cv_folds_used": max_folds,
        "rows_used": int(len(X)),
        "sampled_for_speed": sampled,
        "features_used": {"numeric": num_cols, "categorical": cat_cols},
        "best_model": leaderboard[0] if leaderboard else None,
        "leaderboard": leaderboard,
        "skipped_models": skipped,
    }
