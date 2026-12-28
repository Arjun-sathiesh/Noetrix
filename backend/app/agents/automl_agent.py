"""Agent 7: AutoML Training & Leaderboard Analysis Agent."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage

from app.core.llm import get_llm
from app.core.state import AutoMlExplanation
from app.tools.automl import run_automl_training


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
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """Train the pluggable model zoo and explain the leaderboard."""
    start = time.perf_counter()
    results = run_automl_training(df, ml_spec, models_dir, on_progress=on_progress)
    explanation = _deterministic_explanation(results)
    used_llm = False
    llm_error: str | None = None

    llm = get_llm(temperature=0.0)
    if llm is not None and results.get("leaderboard"):
        try:
            structured = llm.with_structured_output(AutoMlExplanation)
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
            resp = structured.invoke(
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
            explanation = resp.model_dump()
            used_llm = True
        except Exception as exc:
            llm_error = str(exc)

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
