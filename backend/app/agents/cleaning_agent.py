import json
import time
from typing import Any

from app.core.artifacts import ArtifactStore
from app.core.llm import get_llm
from app.core.state import CleaningOperation, CleaningPlan, RunState
from app.tools.cleaning import (
    ALLOWED_ACTIONS,
    apply_cleaning_plan,
    build_heuristic_cleaning_plan,
    validate_cleaning_operations,
)


def propose_cleaning_node(state: RunState) -> dict[str, Any]:
    """Agent 2 (Step 3a): Propose a validated cleaning plan and pause at HITL Gate 1."""
    started = time.perf_counter()
    run_id = state["run_id"]
    store = ArtifactStore()
    profile = store.load_json(state["artifact_paths"]["profile"])
    summary = state["schema_summary"]
    valid_cols = {c["name"] for c in summary["columns"]}

    llm = get_llm(temperature=0.0)
    used_llm = False
    llm_error: str | None = None
    plan: CleaningPlan

    if llm is not None:
        try:
            structured = llm.with_structured_output(CleaningPlan)
            actions_list = ", ".join(sorted(ALLOWED_ACTIONS))
            prompt = (
                "You are a senior data cleaning specialist handling a messy real-world dataset. "
                "Based strictly on the schema summary below, propose a practical, prioritized "
                f"cleaning plan using ONLY these allowed actions: {actions_list}.\n"
                "Rules:\n"
                "- Never invent column names.\n"
                "- Standardize disguised null placeholders before imputing.\n"
                "- Parse numeric_string/currency/percent columns with cast_numeric and datetime_string with cast_datetime.\n"
                "- Replace infinite values before stats or imputation.\n"
                "- Trim whitespace and fix mixed-case category duplicates.\n"
                "- Drop all-null or constant columns.\n"
                "- Prefer median imputation for skewed numeric columns (|skew| >= 1).\n"
                "- Set approved=True for all proposed operations.\n\n"
                f"Schema summary:\n{json.dumps(summary, indent=2)}"
            )
            raw_plan = structured.invoke(prompt)
            validated_ops = validate_cleaning_operations(raw_plan.operations, valid_cols)
            if validated_ops or not summary.get("quality_flags"):
                plan = CleaningPlan(summary=raw_plan.summary, operations=validated_ops)
                used_llm = True
            else:
                # Fallback if LLM returned zero valid ops despite quality flags
                ops = build_heuristic_cleaning_plan(profile)
                plan = CleaningPlan(
                    summary=f"Proposed {len(ops)} cleaning operations based on data profiling rules.",
                    operations=ops,
                )
        except Exception as exc:
            llm_error = str(exc)
            ops = build_heuristic_cleaning_plan(profile)
            plan = CleaningPlan(
                summary=f"Proposed {len(ops)} cleaning operations based on data profiling rules.",
                operations=ops,
            )
    else:
        ops = build_heuristic_cleaning_plan(profile)
        plan = CleaningPlan(
            summary=f"Proposed {len(ops)} cleaning operations based on data profiling rules.",
            operations=ops,
        )

    plan_dicts = [op.model_dump() for op in plan.operations]
    plan_path = store.save_json(
        run_id,
        "cleaning_plan.json",
        {"summary": plan.summary, "operations": plan_dicts},
    )

    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    artifact_paths = dict(state.get("artifact_paths", {}))
    artifact_paths["cleaning_plan"] = plan_path

    trace = list(state.get("trace", []))
    trace_entry: dict[str, Any] = {
        "agent": "cleaning_agent_propose",
        "stage": "step_3_propose_cleaning",
        "used_llm": used_llm,
        "duration_ms": duration_ms,
    }
    if llm_error:
        trace_entry["llm_fallback_reason"] = llm_error
    trace.append(trace_entry)

    return {
        "stage": "awaiting_cleaning_approval",
        "artifact_paths": artifact_paths,
        "cleaning_plan": plan_dicts,
        "cleaning_plan_summary": plan.summary,
        "cleaning_approved": False,
        "hitl_pending": {
            "gate": "cleaning_approval",
            "message": "Review and approve (or toggle) cleaning operations before execution.",
            "operations_count": len(plan_dicts),
        },
        "trace": trace,
    }


def apply_cleaning_node(state: RunState) -> dict[str, Any]:
    """Agent 2 (Step 3b): Execute user-approved cleaning operations deterministically."""
    started = time.perf_counter()
    run_id = state["run_id"]
    store = ArtifactStore()

    raw_df = store.load_parquet(state["raw_data_path"])
    operations = [CleaningOperation(**op) for op in state.get("cleaning_plan", [])]

    cleaned_df, audit_log = apply_cleaning_plan(raw_df, operations)
    clean_path = store.save_parquet(run_id, "clean_analytics.parquet", cleaned_df)
    log_path = store.save_json(run_id, "cleaning_log.json", audit_log)

    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    artifact_paths = dict(state.get("artifact_paths", {}))
    artifact_paths["cleaning_log"] = log_path

    trace = list(state.get("trace", []))
    trace.append(
        {
            "agent": "cleaning_agent_apply",
            "stage": "step_3_apply_cleaning",
            "used_llm": False,
            "duration_ms": duration_ms,
        }
    )

    return {
        "stage": "cleaned",
        "clean_data_path": clean_path,
        "artifact_paths": artifact_paths,
        "cleaning_approved": True,
        "cleaning_log": audit_log,
        "hitl_pending": None,
        "trace": trace,
    }
