"""Anti-leakage deterministic AutoML training & evaluation engine (Agent 7 tool).

Speed & accuracy optimizations (zero external cloud services):
  1. Precompute CV fold preprocessing ONCE per fold (still 100% leak-free).
  2. Speed presets: fast / balanced / thorough.
  3. Two-stage winner refit: balanced & thorough refit the #1 winner on 100% of rows.
  4. Event-callback / generator interface for live SSE progress streaming.
"""

from __future__ import annotations

import math
import time
from pathlib import Path
from typing import Any, Callable

import joblib
import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.cluster import KMeans
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    accuracy_score,
    davies_bouldin_score,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    silhouette_score,
)
from sklearn.model_selection import KFold, StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder, OneHotEncoder, StandardScaler
from threadpoolctl import threadpool_limits

from app.ml_registry import get_models_for_task

ProgressCallback = Callable[[dict[str, Any]], None]

PRESET_CONFIG: dict[str, dict[str, Any]] = {
    "fast": {"cv_sample_cap": 4000, "max_folds": 3, "refit_full_winner": False},
    "balanced": {"cv_sample_cap": 8000, "max_folds": 3, "refit_full_winner": True},
    "thorough": {"cv_sample_cap": 20000, "max_folds": 5, "refit_full_winner": True},
}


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
            continue
        else:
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


def _scoring_config(task_type: str, primary_metric: str) -> tuple[list[str], str, bool]:
    if task_type == "binary_cls":
        allowed = ["f1", "roc_auc", "accuracy", "precision", "recall"]
        key = primary_metric if primary_metric in allowed else "f1"
        return allowed, key, True
    if task_type == "multiclass_cls":
        allowed = ["f1_macro", "accuracy"]
        key = primary_metric if primary_metric in allowed else "f1_macro"
        return allowed, key, True
    if task_type == "regression":
        allowed = ["r2", "rmse", "mae"]
        key = primary_metric if primary_metric in allowed else "rmse"
        return allowed, key, key == "r2"
    return [], "silhouette", True


def _compute_metrics(
    task_type: str,
    model: Any,
    X_mat: np.ndarray,
    y_true: np.ndarray,
) -> dict[str, float]:
    preds = model.predict(X_mat)
    if task_type == "binary_cls":
        res = {
            "f1": float(f1_score(y_true, preds, zero_division=0)),
            "accuracy": float(accuracy_score(y_true, preds)),
            "precision": float(precision_score(y_true, preds, zero_division=0)),
            "recall": float(recall_score(y_true, preds, zero_division=0)),
        }
        try:
            if hasattr(model, "predict_proba"):
                proba = model.predict_proba(X_mat)[:, 1]
                res["roc_auc"] = float(roc_auc_score(y_true, proba))
            elif hasattr(model, "decision_function"):
                dec = model.decision_function(X_mat)
                res["roc_auc"] = float(roc_auc_score(y_true, dec))
            else:
                res["roc_auc"] = float("nan")
        except Exception:
            res["roc_auc"] = float("nan")
        return res
    if task_type == "multiclass_cls":
        return {
            "f1_macro": float(f1_score(y_true, preds, average="macro", zero_division=0)),
            "accuracy": float(accuracy_score(y_true, preds)),
        }
    if task_type == "regression":
        return {
            "r2": float(r2_score(y_true, preds)),
            "rmse": float(math.sqrt(mean_squared_error(y_true, preds))),
            "mae": float(mean_absolute_error(y_true, preds)),
        }
    return {}


def _select_top3_elbow_ks(
    X_mat: np.ndarray,
    k_min: int = 2,
    k_max: int = 10,
) -> tuple[list[int], list[dict[str, Any]]]:
    """
    Automatic Elbow Method (max perpendicular distance to chord / Kneedle heuristic).
    Sweeps k in [k_min..k_max], returns the top 3 candidate k values and the full curve.
    """
    n_samples = int(X_mat.shape[0])
    upper = min(k_max, n_samples - 1)
    if upper < k_min:
        return [2], []

    ks = list(range(k_min, upper + 1))
    inertias: list[float] = []

    # Use a quick subsample for elbow sweep if dataset is huge (>4k rows) for snappy UX
    sweep_mat = X_mat
    if n_samples > 4000:
        rng = np.random.default_rng(42)
        sweep_mat = X_mat[rng.choice(n_samples, size=4000, replace=False)]

    with threadpool_limits(limits=1):
        for k in ks:
            km = KMeans(n_clusters=k, n_init=5, random_state=42)
            km.fit(sweep_mat)
            inertias.append(float(km.inertia_))

    # Normalize k and inertia to [0, 1] and compute distance from line joining endpoints
    k_arr = np.array(ks, dtype=float)
    i_arr = np.array(inertias, dtype=float)
    k_norm = (k_arr - k_arr[0]) / max(float(k_arr[-1] - k_arr[0]), 1e-9)
    i_span = float(i_arr.max() - i_arr.min())
    i_norm = (i_arr - i_arr.min()) / max(i_span, 1e-9)

    p1 = np.array([k_norm[0], i_norm[0]])
    p2 = np.array([k_norm[-1], i_norm[-1]])
    line_vec = p2 - p1
    line_len = max(float(np.linalg.norm(line_vec)), 1e-9)

    distances: list[float] = []
    for kn, ino in zip(k_norm, i_norm):
        pt = np.array([kn, ino])
        rel = pt - p1
        dist = float(abs(line_vec[0] * rel[1] - line_vec[1] * rel[0]) / line_len)
        distances.append(dist)

    ranked_indices = sorted(range(len(ks)), key=lambda idx: distances[idx], reverse=True)
    top3_ks = [ks[idx] for idx in ranked_indices[: min(3, len(ks))]]
    top3_set = set(top3_ks)

    curve = [
        {
            "k": int(k),
            "inertia": _safe_float(iner, 2),
            "elbow_distance": _safe_float(dist, 4),
            "selected": k in top3_set,
        }
        for k, iner, dist in zip(ks, inertias, distances)
    ]
    return top3_ks, curve


def _emit(cb: ProgressCallback | None, event: dict[str, Any]) -> None:
    if cb is not None:
        cb(event)


def run_automl_training(
    df: pd.DataFrame,
    ml_spec: dict[str, Any],
    models_dir: Path,
    on_progress: ProgressCallback | None = None,
) -> dict[str, Any]:
    """
    Train all eligible models from the pluggable registry with strict anti-leakage CV.
    Precomputes fold transforms ONCE per fold, supports fast/balanced/thorough presets,
    and refits the winning model on 100% of rows in balanced/thorough modes.
    """
    models_dir.mkdir(parents=True, exist_ok=True)
    task_type = ml_spec["task_type"]
    target_col = ml_spec.get("target_column")
    excluded = list(ml_spec.get("excluded_columns") or [])
    preset_name = str(ml_spec.get("speed_preset") or "balanced").lower()
    if preset_name not in PRESET_CONFIG:
        preset_name = "balanced"
    preset = PRESET_CONFIG[preset_name]
    requested_folds = int(ml_spec.get("cv_folds") or 5)
    primary_metric = str(ml_spec.get("metric") or "")

    full_work = df.drop_duplicates().copy()
    total_available_rows = int(len(full_work))

    sampled = False
    sample_cap = int(preset["cv_sample_cap"])
    if len(full_work) > sample_cap:
        cv_work = full_work.sample(n=sample_cap, random_state=42)
        sampled = True
    else:
        cv_work = full_work

    specs = get_models_for_task(task_type)
    leaderboard: list[dict[str, Any]] = []
    skipped: list[dict[str, str]] = []

    _emit(
        on_progress,
        {
            "type": "start",
            "preset": preset_name,
            "total_models": len(specs),
            "cv_rows": int(len(cv_work)),
            "total_rows": total_available_rows,
            "sampled": sampled,
            "models": [
                {"key": s.key, "name": s.name, "family": s.family}
                for s in specs
            ],
        },
    )

    if task_type == "clustering":
        X = _prepare_features(cv_work, excluded)
        preprocessor, num_cols, cat_cols = _build_preprocessor(X)
        X_mat = preprocessor.fit_transform(X)
        if X_mat.shape[0] < 6:
            raise ValueError("Clustering requires at least 6 usable rows.")

        # Automatically select the 3 best k values using the Elbow Method (no user guessing!)
        _emit(
            on_progress,
            {
                "type": "fold_prep",
                "message": "Running automatic Elbow Method sweep (k=2..10) to pick top 3 k values…",
            },
        )
        elbow_ks, elbow_curve = _select_top3_elbow_ks(X_mat, k_min=2, k_max=10)
        best_elbow_k = elbow_ks[0]

        # Build dynamic model list using the agent-chosen elbow k values
        from app.ml_registry.base import ModelSpec
        from sklearn.cluster import AgglomerativeClustering, DBSCAN
        from sklearn.mixture import GaussianMixture

        dynamic_specs: list[ModelSpec] = [
            ModelSpec(
                key=f"kmeans_{k}",
                name=f"K-Means (k={k}, elbow)",
                family="Centroid",
                library="scikit-learn",
                builder=lambda p, _k=k: KMeans(**p),
                default_params={"n_clusters": k, "n_init": 10, "random_state": 42},
            )
            for k in elbow_ks
        ]
        dynamic_specs.extend(
            [
                ModelSpec(
                    key=f"agglomerative_{best_elbow_k}",
                    name=f"Agglomerative (k={best_elbow_k}, elbow #1)",
                    family="Hierarchical",
                    library="scikit-learn",
                    builder=lambda p: AgglomerativeClustering(**p),
                    default_params={"n_clusters": best_elbow_k},
                    max_rows=10000,
                ),
                ModelSpec(
                    key=f"gmm_{best_elbow_k}",
                    name=f"Gaussian Mixture (k={best_elbow_k}, elbow #1)",
                    family="Probabilistic",
                    library="scikit-learn",
                    builder=lambda p: GaussianMixture(**p),
                    default_params={"n_components": best_elbow_k, "random_state": 42},
                    max_rows=15000,
                ),
                ModelSpec(
                    key="dbscan",
                    name="DBSCAN",
                    family="Density",
                    library="scikit-learn",
                    builder=lambda p: DBSCAN(**p),
                    default_params={"eps": 0.9, "min_samples": 5},
                    max_rows=10000,
                ),
            ]
        )

        # Re-emit start queue with dynamic elbow models
        _emit(
            on_progress,
            {
                "type": "start",
                "preset": preset_name,
                "total_models": len(dynamic_specs),
                "cv_rows": int(len(cv_work)),
                "total_rows": total_available_rows,
                "sampled": sampled,
                "models": [
                    {"key": s.key, "name": s.name, "family": s.family}
                    for s in dynamic_specs
                ],
            },
        )

        with threadpool_limits(limits=1):
            for idx, spec in enumerate(dynamic_specs, start=1):
                if spec.max_rows and len(X) > spec.max_rows:
                    skip_info = {
                        "model": spec.name,
                        "reason": f"Skipped on {len(X):,} rows (limit {spec.max_rows:,}).",
                    }
                    skipped.append(skip_info)
                    _emit(
                        on_progress,
                        {"type": "model_skipped", "index": idx, "total": len(dynamic_specs), **skip_info},
                    )
                    continue
                _emit(
                    on_progress,
                    {
                        "type": "model_started",
                        "index": idx,
                        "total": len(dynamic_specs),
                        "key": spec.key,
                        "name": spec.name,
                        "family": spec.family,
                    },
                )
                t0 = time.perf_counter()
                try:
                    est = spec.build()
                    labels = est.fit_predict(X_mat)
                    uniq = set(labels) - {-1}
                    if len(uniq) < 2:
                        skip_info = {"model": spec.name, "reason": "Produced fewer than 2 clusters."}
                        skipped.append(skip_info)
                        _emit(
                            on_progress,
                            {"type": "model_skipped", "index": idx, "total": len(dynamic_specs), **skip_info},
                        )
                        continue
                    sil = _safe_float(silhouette_score(X_mat, labels))
                    db = _safe_float(davies_bouldin_score(X_mat, labels))
                    pipe = Pipeline([("preprocessor", preprocessor), ("model", est)])
                    joblib.dump(pipe, models_dir / f"{spec.key}.joblib")
                    entry = {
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
                    leaderboard.append(entry)
                    _emit(
                        on_progress,
                        {"type": "model_done", "index": idx, "total": len(dynamic_specs), "entry": entry},
                    )
                except Exception as exc:
                    skip_info = {"model": spec.name, "reason": str(exc)[:140]}
                    skipped.append(skip_info)
                    _emit(
                        on_progress,
                        {"type": "model_skipped", "index": idx, "total": len(dynamic_specs), **skip_info},
                    )

        leaderboard.sort(
            key=lambda r: r["cv_score"] if r["cv_score"] is not None else -999,
            reverse=True,
        )
        return {
            "task_type": task_type,
            "target_column": None,
            "primary_metric": "silhouette",
            "higher_is_better": True,
            "speed_preset": preset_name,
            "rows_used": int(len(X)),
            "total_available_rows": total_available_rows,
            "winner_refit_rows": int(len(X)),
            "sampled_for_speed": sampled,
            "features_used": {"numeric": num_cols, "categorical": cat_cols},
            "elbow_k_values": elbow_ks,
            "elbow_curve": elbow_curve,
            "best_model": leaderboard[0] if leaderboard else None,
            "leaderboard": leaderboard,
            "skipped_models": skipped,
        }

    # Supervised tasks (binary_cls, multiclass_cls, regression)
    if not target_col or target_col not in full_work.columns:
        raise ValueError(f"Target column {target_col!r} not found in dataset.")

    full_work = full_work[full_work[target_col].notna()].copy()
    total_available_rows = int(len(full_work))
    if total_available_rows < 12:
        raise ValueError("Supervised AutoML requires at least 12 rows with non-null target.")

    cv_work = full_work.sample(n=sample_cap, random_state=42) if total_available_rows > sample_cap else full_work
    sampled = total_available_rows > sample_cap

    y_raw = cv_work[target_col]
    X = _prepare_features(cv_work.drop(columns=[target_col]), excluded)
    preprocessor, num_cols, cat_cols = _build_preprocessor(X)

    label_encoder: LabelEncoder | None = None
    if task_type in {"binary_cls", "multiclass_cls"}:
        label_encoder = LabelEncoder()
        y_full_raw = full_work[target_col].astype(str)
        label_encoder.fit(y_full_raw)
        y = label_encoder.transform(y_raw.astype(str))
        class_counts = pd.Series(y).value_counts()
        if len(class_counts) < 2:
            raise ValueError("Target column has fewer than 2 classes.")
        max_folds = max(2, min(requested_folds, int(preset["max_folds"]), int(class_counts.min())))
        cv = StratifiedKFold(n_splits=max_folds, shuffle=True, random_state=42)
    else:
        y_num = pd.to_numeric(y_raw, errors="coerce").replace([np.inf, -np.inf], np.nan)
        valid_mask = y_num.notna()
        X = X.loc[valid_mask].copy()
        y = y_num.loc[valid_mask].to_numpy()
        max_folds = max(2, min(requested_folds, int(preset["max_folds"]), len(X) // 3))
        cv = KFold(n_splits=max_folds, shuffle=True, random_state=42)

    metric_names, sort_key, higher_is_better = _scoring_config(task_type, primary_metric)

    # OPTIMIZATION #1: Precompute each CV fold's preprocessing ONCE (100% leak-free!)
    _emit(
        on_progress,
        {
            "type": "fold_prep",
            "message": f"Preparing {max_folds} CV folds once (leak-free preprocessing cache)…",
        },
    )
    fold_cache: list[tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]] = []
    for train_idx, val_idx in cv.split(X, y):
        X_tr_df, X_va_df = X.iloc[train_idx], X.iloc[val_idx]
        y_tr, y_va = y[train_idx], y[val_idx]
        fold_pre = clone(preprocessor)
        X_tr_mat = fold_pre.fit_transform(X_tr_df)
        X_va_mat = fold_pre.transform(X_va_df)
        fold_cache.append((X_tr_mat, y_tr, X_va_mat, y_va))

    # Fit once on the CV sample for deployable fallback artifacts
    cv_pre = clone(preprocessor)
    X_cv_mat = cv_pre.fit_transform(X)

    with threadpool_limits(limits=1):
        for idx, spec in enumerate(specs, start=1):
            if spec.max_rows and len(X) > spec.max_rows:
                skip_info = {
                    "model": spec.name,
                    "reason": f"Skipped on {len(X):,} rows (limit {spec.max_rows:,}).",
                }
                skipped.append(skip_info)
                _emit(
                    on_progress,
                    {"type": "model_skipped", "index": idx, "total": len(specs), **skip_info},
                )
                continue

            _emit(
                on_progress,
                {
                    "type": "model_started",
                    "index": idx,
                    "total": len(specs),
                    "key": spec.key,
                    "name": spec.name,
                    "family": spec.family,
                },
            )
            t0 = time.perf_counter()
            try:
                val_metric_lists: dict[str, list[float]] = {m: [] for m in metric_names}
                train_primary_list: list[float] = []

                for X_tr_mat, y_tr, X_va_mat, y_va in fold_cache:
                    est = spec.build()
                    est.fit(X_tr_mat, y_tr)
                    val_m = _compute_metrics(task_type, est, X_va_mat, y_va)
                    tr_m = _compute_metrics(task_type, est, X_tr_mat, y_tr)
                    for m in metric_names:
                        val_metric_lists[m].append(val_m.get(m, float("nan")))
                    train_primary_list.append(tr_m.get(sort_key, float("nan")))

                metrics: dict[str, float | None] = {
                    m: _safe_float(float(np.nanmean(val_metric_lists[m])))
                    for m in metric_names
                }
                cv_val = float(np.nanmean(val_metric_lists[sort_key]))
                train_val = float(np.nanmean(train_primary_list))
                if sort_key in {"rmse", "mae"}:
                    gap = cv_val - train_val
                    overfit_flag = gap > max(0.15 * abs(train_val), 1e-6)
                else:
                    gap = train_val - cv_val
                    overfit_flag = gap > 0.12

                # Save deployable pipeline trained on CV sample
                final_est = spec.build()
                final_est.fit(X_cv_mat, y)
                pipe = Pipeline([("preprocessor", cv_pre), ("model", final_est)])
                joblib.dump(
                    {"pipeline": pipe, "label_encoder": label_encoder, "task_type": task_type},
                    models_dir / f"{spec.key}.joblib",
                )

                entry = {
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
                leaderboard.append(entry)
                _emit(
                    on_progress,
                    {"type": "model_done", "index": idx, "total": len(specs), "entry": entry},
                )
            except Exception as exc:
                skip_info = {"model": spec.name, "reason": str(exc)[:140]}
                skipped.append(skip_info)
                _emit(
                    on_progress,
                    {"type": "model_skipped", "index": idx, "total": len(specs), **skip_info},
                )

    leaderboard.sort(
        key=lambda r: (
            r["cv_score"]
            if r["cv_score"] is not None
            else (-1e18 if higher_is_better else 1e18)
        ),
        reverse=higher_is_better,
    )

    # OPTIMIZATION #2: Two-stage full-dataset refit for the #1 winning model!
    winner_refit_rows = int(len(X))
    if preset["refit_full_winner"] and leaderboard and sampled:
        winner = leaderboard[0]
        winner_spec = next((s for s in specs if s.key == winner["key"]), None)
        if winner_spec is not None:
            _emit(
                on_progress,
                {
                    "type": "refitting_winner",
                    "model": winner["name"],
                    "rows": total_available_rows,
                },
            )
            try:
                X_all = _prepare_features(full_work.drop(columns=[target_col]), excluded)
                if task_type in {"binary_cls", "multiclass_cls"} and label_encoder is not None:
                    y_all = label_encoder.transform(full_work[target_col].astype(str))
                else:
                    y_all_num = pd.to_numeric(full_work[target_col], errors="coerce").replace(
                        [np.inf, -np.inf], np.nan
                    )
                    mask = y_all_num.notna()
                    X_all = X_all.loc[mask].copy()
                    y_all = y_all_num.loc[mask].to_numpy()
                full_pre, _, _ = _build_preprocessor(X_all)
                full_pipe = Pipeline([("preprocessor", full_pre), ("model", winner_spec.build())])
                with threadpool_limits(limits=1):
                    full_pipe.fit(X_all, y_all)
                joblib.dump(
                    {"pipeline": full_pipe, "label_encoder": label_encoder, "task_type": task_type},
                    models_dir / f"{winner_spec.key}.joblib",
                )
                winner_refit_rows = int(len(X_all))
                winner["refit_full_rows"] = winner_refit_rows
            except Exception:
                pass

    return {
        "task_type": task_type,
        "target_column": target_col,
        "primary_metric": sort_key,
        "higher_is_better": higher_is_better,
        "speed_preset": preset_name,
        "cv_folds_used": max_folds,
        "rows_used": int(len(X)),
        "total_available_rows": total_available_rows,
        "winner_refit_rows": winner_refit_rows,
        "sampled_for_speed": sampled,
        "features_used": {"numeric": num_cols, "categorical": cat_cols},
        "best_model": leaderboard[0] if leaderboard else None,
        "leaderboard": leaderboard,
        "skipped_models": skipped,
    }
