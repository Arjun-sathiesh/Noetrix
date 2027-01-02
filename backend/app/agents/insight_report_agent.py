"""Agent 5: Grounded Insight & Reporting Agent (Steps 7-8)."""

from __future__ import annotations

import json
import time
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage

from app.agents.planner import has_revision
from app.core.artifacts import ArtifactStore
from app.core.llm import get_llm
from app.agents.guardrails import fallback_reason, invoke
from app.core.state import FinalInsightsReport, RunState
from app.tools.reporting import (
    render_html_report,
    render_markdown_report,
    verify_numbers_against_artifacts,
)


def _deterministic_insights(
    dataset_name: str,
    profile: dict[str, Any],
    eda: dict[str, Any],
    stats_tests: dict[str, Any],
) -> dict[str, Any]:
    rows = eda.get("row_count", profile.get("row_count", 0))
    cols = eda.get("column_count", profile.get("column_count", 0))
    strong_pairs = eda.get("correlations", {}).get("strong_pairs", [])
    sig_tests = [
        r
        for r in (
            *stats_tests.get("ttest_results", []),
            *stats_tests.get("anova_results", []),
            *stats_tests.get("chi2_results", []),
        )
        if r.get("significant")
    ]
    non_normal = [n["column"] for n in stats_tests.get("normality_tests", []) if not n["is_normal"]]

    key_insights: list[str] = []
    if strong_pairs:
        for p in strong_pairs[:3]:
            key_insights.append(
                f"{p['col_a']} and {p['col_b']} show a {p['strength']} {p['direction']} "
                f"correlation (Pearson r = {p['pearson_r']})."
            )
    for t in sig_tests[:3]:
        key_insights.append(
            f"{t['test']}: {t['note']} (p = {t['p_value']}, {t['effect_metric']} = {t['effect_size']})."
        )
    if not key_insights:
        key_insights.append(
            f"Completed profiling and EDA across {rows:,} rows and {cols} columns with no strong linear correlations detected."
        )

    anomalies: list[str] = []
    if profile.get("duplicate_rows", 0) > 0:
        anomalies.append(f"Original dataset contained {profile['duplicate_rows']} duplicate rows.")
    if non_normal:
        anomalies.append(
            f"Non-normal distributions detected in: {', '.join(non_normal[:5])}."
        )
    for flag in profile.get("quality_flags", [])[:4]:
        anomalies.append(f"{flag.get('column') or 'Dataset'}: {flag.get('detail')}")

    recommendations: list[str] = []
    if strong_pairs:
        top = strong_pairs[0]
        recommendations.append(
            f"Investigate potential multicollinearity or predictive signal between {top['col_a']} and {top['col_b']} (r = {top['pearson_r']})."
        )
    if non_normal:
        recommendations.append(
            f"Prefer robust metrics (median/IQR) or log/power transforms for skewed columns ({', '.join(non_normal[:3])})."
        )
    if profile.get("candidate_targets"):
        recommendations.append(
            f"Proceed to AutoML (Slice 4) to evaluate candidate target columns: {', '.join(profile['candidate_targets'][:3])}."
        )
    if not recommendations:
        recommendations.append("Collect additional domain features or target labels to unlock predictive modeling.")

    limitations = [
        "Observational correlations and hypothesis tests indicate association, not causation.",
        f"Analysis covers {rows:,} rows after user-approved cleaning; rare edge cases may require domain review.",
    ]

    return {
        "executive_summary": (
            f"Noetrix analyzed {dataset_name} ({rows:,} rows, {cols} columns), executing "
            f"{stats_tests.get('summary', {}).get('total_tests', 0)} statistical tests and identifying "
            f"{len(sig_tests)} significant group/association findings and {len(strong_pairs)} notable numeric correlations."
        ),
        "key_insights": key_insights,
        "anomalies_and_risks": anomalies or ["No major data anomalies remained after cleaning."],
        "limitations": limitations,
        "recommendations": recommendations,
    }


def insight_and_report_node(state: RunState) -> dict[str, Any]:
    start = time.perf_counter()
    store = ArtifactStore()
    run_id = state["run_id"]
    dataset_name = state.get("dataset_name", "dataset")
    paths = dict(state.get("artifact_paths", {}))

    profile = store.load_json(paths["profile"])
    eda = store.load_json(paths["eda"])
    stats_tests = store.load_json(paths["stats_tests"])
    charts_meta = state.get("charts_meta", [])

    insights = _deterministic_insights(dataset_name, profile, eda, stats_tests)
    used_llm = False
    llm_error: str | None = None

    llm = None if state.get("execution_mode") == "computed_only" or has_revision(state, "insight_and_report") else get_llm(temperature=0.1)
    if llm is not None:
        try:
            compact = {
                "analysis_focus": state.get("execution_plan", {}).get("strategy", {}).get("focus"),
                "dataset_name": dataset_name,
                "row_count": eda["row_count"],
                "column_count": eda["column_count"],
                "duplicate_rows_raw": profile.get("duplicate_rows", 0),
                "quality_flags": profile.get("quality_flags", [])[:8],
                "candidate_targets": profile.get("candidate_targets", []),
                "strong_pairs": eda["correlations"]["strong_pairs"][:6],
                "stats_summary": stats_tests["summary"],
                "significant_tests": [
                    r
                    for r in (
                        *stats_tests.get("ttest_results", []),
                        *stats_tests.get("anova_results", []),
                        *stats_tests.get("chi2_results", []),
                    )
                    if r.get("significant")
                ][:8],
                "non_normal_columns": [
                    n["column"] for n in stats_tests["normality_tests"] if not n["is_normal"]
                ],
            }
            resp = invoke(llm, FinalInsightsReport,
                [
                    SystemMessage(
                        content=(
                            "You are Agent 5 (Principal Analytics Reporter) in Noetrix. "
                            "Synthesize executive insights, anomalies, limitations, and prioritized recommendations. "
                            "CRITICAL: Every single number you cite MUST come verbatim from the provided JSON."
                        )
                    ),
                    HumanMessage(content=json.dumps(compact)),
                ]
            )
            insights = resp.model_dump()
            used_llm = True
        except Exception as exc:
            llm_error = fallback_reason(exc)

    grounding = verify_numbers_against_artifacts(insights, eda, stats_tests, profile)

    insights_payload = {"insights": insights, "grounding_check": grounding}
    insights_path = store.save_json(run_id, "insights.json", insights_payload)

    md_report = render_markdown_report(
        dataset_name, run_id, profile, eda, stats_tests, insights, grounding, charts_meta
    )
    html_report = render_html_report(
        dataset_name, run_id, profile, eda, stats_tests, insights, grounding, charts_meta
    )

    md_path = store.save_bytes(run_id, "report.md", md_report.encode("utf-8"))
    html_path = store.save_bytes(run_id, "report.html", html_report.encode("utf-8"))

    paths["insights"] = insights_path
    paths["report_md"] = md_path
    paths["report_html"] = html_path

    duration_ms = round((time.perf_counter() - start) * 1000, 1)
    trace = list(state.get("trace", []))
    entry: dict[str, Any] = {
        "agent": "insight_report_agent",
        "stage": "report_ready",
        "used_llm": used_llm,
        "duration_ms": duration_ms,
    }
    if llm_error:
        entry["llm_fallback_reason"] = llm_error
    trace.append(entry)

    return {
        "stage": "report_ready",
        "artifact_paths": paths,
        "insights": insights,
        "grounding_check": grounding,
        "trace": trace,
    }
