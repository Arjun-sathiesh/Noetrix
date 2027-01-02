"""Agent 8: Optuna Hyperparameter Tuning & Explainability Agent."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage

from app.core.llm import get_llm
from app.agents.guardrails import fallback_reason, invoke, grounded
from app.core.state import TuningInsight
from app.tools.tuning import run_optuna_tuning_and_explain


def _deterministic_tuning_insight(res: dict[str, Any]) -> dict[str, Any]:
    metric = res["primary_metric"]
    tuned = res["tuned_cv_score"]
    base = res.get("baseline_score")
    delta = res.get("score_delta")
    top_feats = res.get("feature_importance", [])

    if base is not None and delta is not None:
        direction = "improved" if res["improved"] else "shifted"
        imp_text = (
            f"Optuna tuned {res['model_name']} across {res['n_trials_completed']} trials; "
            f"CV {metric} {direction} from {base} to {tuned} (delta: {delta:+})."
        )
    else:
        imp_text = (
            f"Optuna tuned {res['model_name']} across {res['n_trials_completed']} trials, "
            f"achieving CV {metric} = {tuned}."
        )

    if res.get("class_weight_selected") == "balanced":
        imp_text += " Optuna selected class_weight='balanced' to improve rare-class sensitivity."

    drivers = [
        f"{f['feature']}: importance {f['importance']} (±{f['std']})"
        for f in top_feats[:5]
    ]
    return {
        "summary": (
            f"Completed tuning & explainability for {res['model_name']} and refit the final "
            f"pipeline on all {res['refit_total_rows']:,} rows."
        ),
        "improvement_analysis": imp_text,
        "top_drivers_narrative": drivers or ["Feature importance values were near zero."],
        "bias_or_leakage_notes": [
            "Inspect the top feature above: if one column dominates unusually strongly, verify it is available at prediction time (no target leakage)."
        ],
    }


def run_tuning_agent(
    df,
    ml_spec: dict[str, Any],
    model_key: str,
    run_id: str,
    run_dir: Path,
    n_trials: int = 12,
    allow_class_weight: bool = True,
    baseline_score: float | None = None,
    *, computed_only: bool = False,
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    start = time.perf_counter()
    results = run_optuna_tuning_and_explain(
        df=df,
        ml_spec=ml_spec,
        model_key=model_key,
        run_id=run_id,
        run_dir=run_dir,
        n_trials=n_trials,
        allow_class_weight=allow_class_weight,
        baseline_score=baseline_score,
    )
    insight = _deterministic_tuning_insight(results)
    used_llm = False
    llm_error: str | None = None

    llm = None if computed_only else get_llm(temperature=0.0)
    if llm is not None:
        try:
            compact = {
                "model_name": results["model_name"],
                "primary_metric": results["primary_metric"],
                "baseline_score": results["baseline_score"],
                "tuned_cv_score": results["tuned_cv_score"],
                "tuned_train_score": results["tuned_train_score"],
                "score_delta": results["score_delta"],
                "best_params": results["best_params"],
                "class_weight_selected": results["class_weight_selected"],
                "top_features": results["feature_importance"][:8],
                "refit_total_rows": results["refit_total_rows"],
            }
            resp = invoke(llm, TuningInsight,
                [
                    SystemMessage(
                        content=(
                            "You are Agent 8 (Tuning & Explainability Specialist) in Noetrix. "
                            "Explain the Optuna tuning result, before/after metric change, top predictive drivers "
                            "in plain English, and any potential bias or leakage concerns. Cite ONLY exact numbers from the JSON."
                        )
                    ),
                    HumanMessage(content=json.dumps(compact)),
                ]
            )
            insight = grounded(resp, compact)
            used_llm = True
        except Exception as exc:
            llm_error = fallback_reason(exc)

    duration_ms = round((time.perf_counter() - start) * 1000, 1)
    trace_entry: dict[str, Any] = {
        "agent": "tuning_explain_agent",
        "stage": "tuned_and_explained",
        "used_llm": used_llm,
        "duration_ms": duration_ms,
    }
    if llm_error:
        trace_entry["llm_fallback_reason"] = llm_error

    return results, insight, trace_entry
