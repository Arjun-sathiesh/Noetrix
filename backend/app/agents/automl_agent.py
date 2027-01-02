"""AutoML agent with proposal, human approval and training phases."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage

from app.core.llm import get_llm
from app.agents.guardrails import fallback_reason, invoke, grounded, Rejected
from app.core.state import AutoMlExplanation, MlSpec
from app.tools.automl import run_automl_training, _scoring_config


def _deterministic_explanation(results: dict[str, Any]) -> dict[str, Any]:
    winner = results.get("best_model")
    board = results.get("leaderboard", [])
    if not winner:
        return {
            "summary": "No models completed training successfully.",
            "winner_rationale": "Check skipped model reasons and feature columns.",
            "overfitting_notes": [],
            "next_steps": ["Adjust excluded columns or target selection and retry."],
        }

    overfit = [
        f"{m['name']} shows a train/val gap of {m['overfit_gap']} on {m['primary_metric']}."
        for m in board
        if m.get("overfitting_warning")
    ]
    return {
        "summary": (
            f"Trained {len(board)} models for {results['task_type']} on "
            f"{results['rows_used']:,} rows using anti-leakage cross-validation."
        ),
        "winner_rationale": (
            f"{winner['name']} ({winner['library']}) led with "
            f"{winner['primary_metric']} = {winner['cv_score']} in {winner['fit_time_ms']} ms."
        ),
        "overfitting_notes": overfit or ["No major overfitting warnings detected across top models."],
        "next_steps": [
            f"Download {winner['artifact_file']} for inference or proceed to hyperparameter tuning (Slice 5).",
            "Inspect SHAP feature importances to validate business alignment.",
        ],
    }


def run_automl_agent(
    df,
    ml_spec: dict[str, Any],
    models_dir: Path,
    on_progress=None,
    *, computed_only: bool = False,
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """Train the pluggable model zoo and explain the leaderboard."""
    if ml_spec.get("confirmed") is not True:
        raise ValueError("Review and explicitly approve ML settings before training.")
    start = time.perf_counter()
    results = run_automl_training(df, ml_spec, models_dir, on_progress=on_progress)
    explanation = _deterministic_explanation(results)
    used_llm = False
    llm_error: str | None = None

    llm = None if computed_only else get_llm(temperature=0.0)
    if llm is not None and results.get("leaderboard"):
        try:
            compact = {
                "task_type": results["task_type"],
                "primary_metric": results["primary_metric"],
                "rows_used": results["rows_used"],
                "leaderboard_top": [
                    {
                        "name": m["name"],
                        "family": m["family"],
                        "cv_score": m["cv_score"],
                        "train_score": m["train_score"],
                        "overfit_gap": m["overfit_gap"],
                        "fit_time_ms": m["fit_time_ms"],
                        "overfitting_warning": m["overfitting_warning"],
                    }
                    for m in results["leaderboard"][:8]
                ],
                "skipped_count": len(results.get("skipped_models", [])),
            }
            resp = invoke(llm, AutoMlExplanation,
                [
                    SystemMessage(
                        content=(
                            "You are Agent 7 (AutoML Specialist) in Noetrix. "
                            "Explain the leaderboard results, why the top model won (accuracy vs speed vs stability), "
                            "any overfitting gaps, and concise next steps. Cite ONLY exact numbers from the JSON."
                        )
                    ),
                    HumanMessage(content=json.dumps(compact)),
                ]
            )
            explanation = grounded(resp, compact)
            used_llm = True
        except Exception as exc:
            llm_error = fallback_reason(exc)

    duration_ms = round((time.perf_counter() - start) * 1000, 1)
    trace_entry: dict[str, Any] = {
        "agent": "automl_agent",
        "stage": "automl_trained",
        "used_llm": used_llm,
        "duration_ms": duration_ms,
    }
    if llm_error:
        trace_entry["llm_fallback_reason"] = llm_error

    return results, explanation, trace_entry


def _heuristic_frame(goal: str, summary: dict[str, Any]) -> MlSpec:
    goal_l = goal.lower()
    cols = summary.get("columns", [])
    col_names = [c["name"] for c in cols]
    id_cols = [c["name"] for c in cols if c.get("role") in {"id_like", "text_or_id"}]
    drop_cols = [
        c["name"] for c in cols if c.get("is_all_null") or c.get("is_constant")
    ]
    excluded = sorted(set(id_cols + drop_cols))

    if any(k in goal_l for k in ("cluster", "segment", "group customers", "unsupervised")):
        return MlSpec(
            goal=goal,
            task_type="clustering",
            target_column=None,
            metric="silhouette",
            cv_folds=5,
            excluded_columns=excluded,
            reasoning="Goal indicates unsupervised segmentation; silhouette score ranks cluster separation.",
            confirmed=False,
        )

    # Match column name mentioned in user's goal
    target: str | None = None
    for name in col_names:
        if name.lower() in goal_l and name not in excluded:
            target = name
            break
    if not target:
        candidates = summary.get("candidate_targets", [])
        target = candidates[0] if candidates else (col_names[-1] if col_names else None)

    target_info = next((c for c in cols if c["name"] == target), None)
    if target_info:
        n_uniq = int(target_info.get("n_unique") or 0)
        role = str(target_info.get("role") or "")
        if role in {"boolean", "categorical"} or (n_uniq == 2):
            task_type = "binary_cls" if n_uniq == 2 else "multiclass_cls"
            metric = "f1" if n_uniq == 2 else "f1_macro"
        elif role == "numeric" and n_uniq <= 10 and any(
            k in goal_l for k in ("classify", "class", "churn", "predict if", "whether")
        ):
            task_type = "binary_cls" if n_uniq == 2 else "multiclass_cls"
            metric = "f1" if n_uniq == 2 else "f1_macro"
        else:
            task_type = "regression"
            metric = "rmse"
    else:
        task_type = "binary_cls"
        metric = "f1"

    return MlSpec(
        goal=goal,
        task_type=task_type,
        target_column=target,
        metric=metric,
        cv_folds=5,
        excluded_columns=[c for c in excluded if c != target],
        reasoning=(
            f"Detected {task_type} targeting '{target}' with '{metric}' "
            f"(excluding {len(excluded)} ID/constant/all-null columns to prevent leakage)."
        ),
        confirmed=False,
    )


def frame_ml_problem(goal: str, summary: dict[str, Any], *, computed_only=False) -> tuple[dict[str, Any], dict[str, Any]]:
    """Propose settings within AutoML and wait for explicit human confirmation."""
    start = time.perf_counter()
    valid_cols = {c["name"] for c in summary.get("columns", [])}
    spec = _heuristic_frame(goal, summary)
    used_llm = False
    llm_error: str | None = None

    llm = None if computed_only else get_llm(temperature=0.0)
    if llm is not None:
        try:
            resp = invoke(llm, MlSpec,
                [
                    SystemMessage(
                        content=(
                            "You are the AutoML Agent in Noetrix, preparing settings for human review. "
                            "Given the user's plain-English goal and the dataset schema summary, "
                            "classify the task as binary_cls, multiclass_cls, regression, or clustering. "
                            "Pick the best target_column (None for clustering), metric "
                            "(f1/roc_auc/accuracy for binary_cls; f1_macro/accuracy for multiclass_cls; "
                            "rmse/mae/r2 for regression; silhouette for clustering), "
                            "and exclude ID/constant/all-null/leakage columns. Never invent column names."
                        )
                    ),
                    HumanMessage(
                        content=json.dumps({"user_goal": goal, "schema_summary": summary})
                    ),
                ]
            )
            if (resp.confirmed or set(resp.excluded_columns) - valid_cols
                    or resp.target_column in resp.excluded_columns
                    or (resp.task_type == "clustering" and resp.target_column is not None)
                    or (resp.task_type != "clustering" and resp.target_column not in valid_cols)
                    or not valid_cols.difference(resp.excluded_columns, {resp.target_column})):
                raise Rejected()
            # Validate against real columns
            cleaned_target = resp.target_column
            cleaned_excl = list(dict.fromkeys(resp.excluded_columns))
            if cleaned_target:
                target_info = next(c for c in summary["columns"] if c["name"] == cleaned_target)
                if target_info.get("is_all_null") or target_info.get("is_constant"):
                    raise Rejected()
            # Safety guard: ensure binary_cls vs multiclass_cls matches actual target cardinality
            task_type = resp.task_type
            metric = resp.metric
            reasoning = resp.reasoning
            if cleaned_target and task_type in {"binary_cls", "multiclass_cls"}:
                n_uniq = int(target_info.get("n_unique") or 0)
                if task_type == "binary_cls" and n_uniq > 2:
                    task_type = "multiclass_cls"
                    if metric in {"f1", "roc_auc", "precision", "recall"}:
                        metric = "f1_macro"
                    reasoning = (
                        f"{reasoning} (Auto-adjusted to multiclass_cls with {metric} "
                        f"because '{cleaned_target}' has {n_uniq} unique classes.)"
                    )
                elif task_type == "multiclass_cls" and n_uniq == 2:
                    task_type = "binary_cls"
                    if metric == "f1_macro":
                        metric = "f1"
            if _scoring_config(task_type, metric)[1] != metric:
                raise Rejected()
            spec = MlSpec(
                goal=goal,
                task_type=task_type,
                target_column=cleaned_target,
                metric=metric,
                cv_folds=resp.cv_folds,
                excluded_columns=cleaned_excl,
                reasoning=reasoning,
                confirmed=False,
            )
            used_llm = True
        except Exception as exc:
            llm_error = fallback_reason(exc)

    duration_ms = round((time.perf_counter() - start) * 1000, 1)
    trace_entry: dict[str, Any] = {
        "agent": "automl_agent",
        "stage": "automl_awaiting_approval",
        "used_llm": used_llm,
        "duration_ms": duration_ms,
    }
    if llm_error:
        trace_entry["llm_fallback_reason"] = llm_error

    return spec.model_dump(), trace_entry
