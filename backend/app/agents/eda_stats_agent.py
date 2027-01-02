"""Agent 3: EDA & Statistical Testing Agent (Steps 4-5)."""

from __future__ import annotations

import json
import time
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage

from app.agents.planner import has_revision
from app.core.artifacts import ArtifactStore
from app.core.llm import get_llm
from app.agents.guardrails import fallback_reason, invoke, grounded
from app.core.state import RunState, StatisticalSummaryInsight
from app.tools.eda import compute_eda
from app.tools.stats_tests import run_statistical_tests


def _deterministic_stats_insight(eda: dict[str, Any], stats_tests: dict[str, Any]) -> dict[str, Any]:
    strong_pairs = eda.get("correlations", {}).get("strong_pairs", [])
    num_cols = eda.get("numeric_columns", [])
    cat_cols = eda.get("categorical_columns", [])
    summary = stats_tests.get("summary", {})

    key_patterns: list[str] = []
    if strong_pairs:
        top = strong_pairs[0]
        key_patterns.append(
            f"Strongest numeric correlation is {top['col_a']} vs {top['col_b']} "
            f"(Pearson r = {top['pearson_r']}, {top['strength']} {top['direction']})."
        )
    for num in eda.get("numeric_summary", [])[:2]:
        skew = num.get("skewness") or 0
        if abs(skew) >= 1.0:
            direction = "right-skewed" if skew > 0 else "left-skewed"
            key_patterns.append(
                f"{num['column']} is strongly {direction} (skewness {skew}, median {num['median']})."
            )
    if not key_patterns and num_cols:
        key_patterns.append(f"Analyzed {len(num_cols)} numeric and {len(cat_cols)} categorical columns.")

    notable_tests: list[str] = []
    for t in (
        *stats_tests.get("ttest_results", []),
        *stats_tests.get("anova_results", []),
        *stats_tests.get("chi2_results", []),
    ):
        if t.get("significant"):
            notable_tests.append(
                f"{t['test']}: {t['note']} (p = {t['p_value']}, {t['effect_metric']} = {t['effect_size']})."
            )
        if len(notable_tests) >= 4:
            break

    return {
        "overview": (
            f"Completed exploratory analysis on {eda.get('row_count', 0):,} rows and "
            f"{eda.get('column_count', 0)} columns, running {summary.get('total_tests', 0)} "
            f"statistical tests ({summary.get('significant_group_or_assoc_findings', 0)} significant findings)."
        ),
        "key_patterns": key_patterns,
        "notable_tests": notable_tests,
    }


def eda_and_stats_node(state: RunState) -> dict[str, Any]:
    start = time.perf_counter()
    store = ArtifactStore()
    run_id = state["run_id"]
    data_path = state.get("clean_data_path") or state["raw_data_path"]

    df = store.load_parquet(data_path)
    # The statistics tools cap the number of columns examined per family.
    priority = state.get("execution_plan", {}).get("strategy", {}).get("priority_columns", [])
    if priority:
        df = df[priority + [c for c in df if c not in priority]]
    eda = compute_eda(df)
    tests_enabled = state.get("execution_plan", {}).get("tests", True)
    stats_tests = run_statistical_tests(
        df if tests_enabled else df.iloc[:0, :0],
        strict=state.get("execution_mode") == "strict" or has_revision(state, "eda_and_stats"),
    )

    eda_path = store.save_json(run_id, "eda.json", eda)
    stats_path = store.save_json(run_id, "stats_tests.json", stats_tests)

    insight = _deterministic_stats_insight(eda, stats_tests)
    used_llm = False
    llm_error: str | None = None

    llm = None if state.get("execution_mode") == "computed_only" or has_revision(state, "eda_and_stats") else get_llm(temperature=0.0)
    if llm is not None:
        try:
            compact = {
                "analysis_focus": state.get("execution_plan", {}).get("strategy", {}).get("focus"),
                "row_count": eda["row_count"],
                "numeric_columns": eda["numeric_columns"],
                "categorical_columns": eda["categorical_columns"],
                "strong_pairs": eda["correlations"]["strong_pairs"][:6],
                "stats_summary": stats_tests["summary"],
                "top_ttests": stats_tests["ttest_results"][:4],
                "top_anova": stats_tests["anova_results"][:4],
                "top_chi2": stats_tests["chi2_results"][:4],
                "non_normal": [
                    n["column"] for n in stats_tests["normality_tests"] if not n["is_normal"]
                ],
            }
            resp = invoke(llm, StatisticalSummaryInsight,
                [
                    SystemMessage(
                        content=(
                            "You are Agent 3 (EDA & Statistical Analyst) in Noetrix. "
                            "Interpret ONLY the exact computed numbers below. Never invent statistics."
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
    paths = dict(state.get("artifact_paths", {}))
    paths["eda"] = eda_path
    paths["stats_tests"] = stats_path

    trace = list(state.get("trace", []))
    entry: dict[str, Any] = {
        "agent": "eda_stats_agent",
        "stage": "eda_completed",
        "used_llm": used_llm,
        "duration_ms": duration_ms,
    }
    if llm_error:
        entry["llm_fallback_reason"] = llm_error
    trace.append(entry)

    return {
        "stage": "eda_completed",
        "artifact_paths": paths,
        "eda_summary": {
            "row_count": eda["row_count"],
            "column_count": eda["column_count"],
            "strong_pairs_count": len(eda["correlations"]["strong_pairs"]),
            "total_tests": stats_tests["summary"]["total_tests"],
            "significant_findings": stats_tests["summary"]["significant_group_or_assoc_findings"],
        },
        "stats_insight": insight,
        "trace": trace,
    }
