"""Agent 4: Visualization Agent (Step 6)."""

from __future__ import annotations

import json
import time
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage

from app.agents.planner import has_revision
from app.core.artifacts import ArtifactStore
from app.core.llm import get_llm
from app.agents.guardrails import fallback_reason, invoke, Rejected
from app.core.state import RunState, VisualizationPlan
from app.tools.visualization import build_charts
from app.agents.critics import numbers


def visualization_node(state: RunState) -> dict[str, Any]:
    start = time.perf_counter()
    store = ArtifactStore()
    run_id = state["run_id"]
    paths = dict(state.get("artifact_paths", {}))

    data_path = state.get("clean_data_path") or state["raw_data_path"]
    df = store.load_parquet(data_path)
    eda = store.load_json(paths["eda"])
    stats_tests = store.load_json(paths["stats_tests"])

    charts = build_charts(df, eda, stats_tests, max_charts=state.get("execution_plan", {}).get("max_charts", 20))
    mismatch = False

    used_llm = False
    llm_error: str | None = None
    llm = None if state.get("execution_mode") == "computed_only" or has_revision(state, "visualization") else get_llm(temperature=0.0)
    if llm is not None and charts:
        try:
            chart_briefs = [
                {
                    "chart_id": c["id"],
                    "chart_type": c["chart_type"],
                    "default_title": c["title"],
                    "default_caption": c["caption"],
                }
                for c in charts
            ]
            resp = invoke(llm, VisualizationPlan,
                [
                    SystemMessage(
                        content=(
                            "You are Agent 4 (Data Visualization Specialist) in Noetrix. "
                            "Refine each chart title and write a concise, grounded caption. "
                            "Keep every number identical to the default caption."
                        )
                    ),
                    HumanMessage(content=json.dumps(chart_briefs)),
                ]
            )
            by_id = {cap.chart_id: cap for cap in resp.captions}
            if (not by_id or len(by_id) != len(resp.captions)
                    or not by_id.keys() <= {c["id"] for c in charts}):
                raise Rejected()
            for chart in charts:
                if chart["id"] in by_id:
                    proposed = by_id[chart["id"]]
                    if (numbers(proposed.caption) != numbers(chart["caption"]) or
                            numbers(proposed.title) != numbers(chart["title"])):
                        mismatch = True
                    chart["title"] = by_id[chart["id"]].title
                    chart["caption"] = by_id[chart["id"]].caption
                    if "layout" in chart["figure"] and "title" in chart["figure"]["layout"]:
                        chart["figure"]["layout"]["title"]["text"] = chart["title"]
            used_llm = True
        except Exception as exc:
            llm_error = fallback_reason(exc)

    charts_path = store.save_json(run_id, "charts.json", {"charts": charts})
    paths["charts"] = charts_path

    charts_meta = [
        {
            "id": c["id"],
            "title": c["title"],
            "chart_type": c["chart_type"],
            "caption": c["caption"],
        }
        for c in charts
    ]

    duration_ms = round((time.perf_counter() - start) * 1000, 1)
    trace = list(state.get("trace", []))
    entry: dict[str, Any] = {
        "agent": "visualization_agent",
        "stage": "visualized",
        "used_llm": used_llm,
        "duration_ms": duration_ms,
    }
    if llm_error:
        entry["llm_fallback_reason"] = llm_error
    trace.append(entry)

    return {
        "stage": "visualized",
        "artifact_paths": paths,
        "charts_meta": charts_meta,
        "caption_mismatch": mismatch,
        "trace": trace,
    }
