import json
import time
from typing import Any

from app.core.artifacts import ArtifactStore
from app.core.llm import get_llm
from app.agents.guardrails import fallback_reason, invoke, grounded
from app.core.state import ProfileInsight, RunState
from app.tools.ingestion import load_dataset_with_meta
from app.tools.profiling import compact_schema_summary, profile_dataframe
from app.core.jobs import run_task


def _fallback_profile_insight(summary: dict[str, Any]) -> dict[str, Any]:
    id_cols = [c["name"] for c in summary["columns"] if c["role"] in {"id_like", "text_or_id"}]
    concerns = [f"{f['column'] or 'table'}: {f['detail']}" for f in summary["quality_flags"][:10]]
    return {
        "overview": (
            f"Dataset has {summary['row_count']} rows, {summary['column_count']} columns, "
            f"and {summary['duplicate_rows']} duplicate rows."
        ),
        "quality_concerns": concerns,
        "id_or_leakage_columns": id_cols,
        "candidate_target_columns": summary["candidate_targets"],
    }


def ingest_node(state: RunState) -> dict[str, Any]:
    return run_task("app.agents.profiler_agent", "_ingest", state)


def _ingest(state: RunState) -> dict[str, Any]:
    """Read the upload once and expose only dimensions, names and inferred types."""
    store = ArtifactStore()
    df, meta = load_dataset_with_meta(state["raw_upload_path"])
    path = store.save_parquet(state["run_id"], "raw.parquet", df)
    numeric = set(df.select_dtypes(include="number").columns)
    columns = [{"name": name, "dtype": str(dtype),
                "role": "numeric" if name in numeric else "unknown"}
               for name, dtype in df.dtypes.items()]
    return {"stage": "ingested", "raw_data_path": path, "ingestion_meta": meta,
            "schema_summary": {"row_count": len(df), "column_count": len(columns),
                               "columns": columns}}


def profile_node(state: RunState) -> dict[str, Any]:
    started = time.perf_counter()
    run_id = state["run_id"]
    store = ArtifactStore()
    df = store.load_parquet(state["raw_data_path"])
    profile = profile_dataframe(df)
    profile_path = store.save_json(run_id, "profile.json", profile)
    summary = compact_schema_summary(profile)

    llm = None if state.get("execution_mode") == "computed_only" else get_llm(temperature=0.0)
    used_llm = False
    llm_error: str | None = None
    insight: dict[str, Any]

    if llm is not None:
        try:
            prompt = (
                "You are a senior data analyst profiling a real-world dataset. "
                "Analyze this compact schema summary (do NOT invent any numbers). "
                "Summarize the dataset, list the most important data quality concerns, "
                "identify likely ID/leakage columns, and note promising candidate ML "
                "target columns.\n\n"
                f"Schema summary:\n{json.dumps(summary, indent=2)}"
            )
            result = invoke(llm, ProfileInsight, prompt)
            insight = grounded(result, summary)
            # Filter hallucinated column names against real columns
            valid_cols = {c["name"] for c in summary["columns"]}
            insight["id_or_leakage_columns"] = [
                c for c in insight.get("id_or_leakage_columns", []) if c in valid_cols
            ]
            insight["candidate_target_columns"] = [
                c for c in insight.get("candidate_target_columns", []) if c in valid_cols
            ]
            used_llm = True
        except Exception as exc:
            llm_error = fallback_reason(exc)
            insight = _fallback_profile_insight(summary)
    else:
        insight = _fallback_profile_insight(summary)

    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    artifact_paths = dict(state.get("artifact_paths", {}))
    artifact_paths["profile"] = profile_path

    trace = list(state.get("trace", []))
    trace_entry: dict[str, Any] = {
        "agent": "profiler_agent",
        "stage": "profile",
        "used_llm": used_llm,
        "duration_ms": duration_ms,
    }
    if llm_error:
        trace_entry["llm_fallback_reason"] = llm_error
    trace.append(trace_entry)

    return {
        "stage": "profiled",
        "artifact_paths": artifact_paths,
        "schema_summary": summary,
        "profile_insight": insight,
        "trace": trace,
    }
