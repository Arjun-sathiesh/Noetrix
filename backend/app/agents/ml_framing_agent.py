"""Agent 6: ML Problem Framing Agent (AutoML Entry + HITL Gate 2)."""

from __future__ import annotations

import json
import time
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage

from app.core.llm import get_llm
from app.core.state import MlSpec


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


def frame_ml_problem(goal: str, summary: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Run Agent 6 to convert plain-English intent into a validated MlSpec awaiting HITL Gate 2."""
    start = time.perf_counter()
    valid_cols = {c["name"] for c in summary.get("columns", [])}
    spec = _heuristic_frame(goal, summary)
    used_llm = False
    llm_error: str | None = None

    llm = get_llm(temperature=0.0)
    if llm is not None:
        try:
            structured = llm.with_structured_output(MlSpec)
            resp = structured.invoke(
                [
                    SystemMessage(
                        content=(
                            "You are Agent 6 (ML Problem Framing Specialist) in Noetrix. "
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
            # Validate against real columns
            cleaned_target = resp.target_column if resp.target_column in valid_cols else spec.target_column
            if resp.task_type == "clustering":
                cleaned_target = None
            cleaned_excl = [
                c for c in resp.excluded_columns if c in valid_cols and c != cleaned_target
            ]
            # Safety guard: ensure binary_cls vs multiclass_cls matches actual target cardinality
            task_type = resp.task_type
            metric = resp.metric
            reasoning = resp.reasoning
            if cleaned_target and task_type in {"binary_cls", "multiclass_cls"}:
                col_meta = next(
                    (c for c in summary.get("columns", []) if c["name"] == cleaned_target),
                    None,
                )
                n_uniq = int(col_meta.get("n_unique") or 0) if col_meta else 0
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
            llm_error = str(exc)

    duration_ms = round((time.perf_counter() - start) * 1000, 1)
    trace_entry: dict[str, Any] = {
        "agent": "ml_framing_agent",
        "stage": "hitl_gate_2_ml_framing",
        "used_llm": used_llm,
        "duration_ms": duration_ms,
    }
    if llm_error:
        trace_entry["llm_fallback_reason"] = llm_error

    return spec.model_dump(), trace_entry
