import json
import time
from typing import Any

from app.agents.planner import send
from app.core.artifacts import ArtifactStore
from app.core.llm import get_llm
from app.agents.guardrails import fallback_reason, invoke, Rejected
from app.core.state import CleaningOperation, CleaningPlan, RunState
from app.tools.cleaning import (
    ALLOWED_ACTIONS,
    apply_cleaning_plan,
    build_heuristic_cleaning_plan,
    validate_cleaning_operations,
)


_CRITICAL_FLOOR_ACTIONS = {
    "drop_duplicates",
    "standardize_nulls",
    "replace_inf_with_nan",
    "cast_numeric",
    "cast_datetime",
}


def _op_category(action: str) -> str:
    """Group interchangeable cleaning actions so Hybrid Mode never emits conflicting ops."""
    if action.startswith("impute_"):
        return "impute"
    if action in {"normalize_strings", "normalize_case"}:
        return "normalize_text"
    return action


def _merge_hybrid_plan(
    llm_ops: list[CleaningOperation],
    baseline_ops: list[CleaningOperation],
) -> tuple[list[CleaningOperation], int, int]:
    """
    Merge Gemini's prioritized plan with deterministic baseline coverage:
      - Keeps every validated Gemini op (preserving Gemini's strategy & reasoning).
      - Avoids conflicting ops on the same (column, category) — e.g., mean vs median impute.
      - Restores missed critical integrity ops with approved=True.
      - Surfaces missed judgment/optional ops with approved=False so the user decides.
    Returns (merged_ops, restored_critical_count, restored_optional_count).
    """
    merged: list[CleaningOperation] = []
    covered_keys: set[tuple[str | None, str]] = set()
    dropped_cols: set[str] = set()

    for op in llm_ops:
        merged.append(op)
        key = (op.column, _op_category(op.action))
        covered_keys.add(key)
        covered_keys.add((op.column, op.action))
        if op.action == "drop_column" and op.column:
            dropped_cols.add(op.column)

    restored_critical = 0
    restored_optional = 0

    for base_op in baseline_ops:
        if base_op.column and base_op.column in dropped_cols:
            continue
        key = (base_op.column, _op_category(base_op.action))
        if key in covered_keys or (base_op.column, base_op.action) in covered_keys:
            continue

        if base_op.action in _CRITICAL_FLOOR_ACTIONS:
            merged.append(
                CleaningOperation(
                    id=base_op.id,
                    action=base_op.action,
                    column=base_op.column,
                    reason=f"[Safety floor] {base_op.reason}",
                    approved=True,
                    params=base_op.params,
                )
            )
            restored_critical += 1
        else:
            merged.append(
                CleaningOperation(
                    id=base_op.id,
                    action=base_op.action,
                    column=base_op.column,
                    reason=f"[Optional · skipped by Gemini] {base_op.reason}",
                    approved=False,
                    params=base_op.params,
                )
            )
            restored_optional += 1

        covered_keys.add(key)
        covered_keys.add((base_op.column, base_op.action))

    # Re-index sequentially
    reindexed = [
        CleaningOperation(
            id=f"op_{idx}",
            action=op.action,
            column=op.column,
            reason=op.reason,
            approved=op.approved,
            params=op.params,
        )
        for idx, op in enumerate(merged, start=1)
    ]
    return reindexed, restored_critical, restored_optional


def propose_cleaning_node(state: RunState) -> dict[str, Any]:
    """Agent 2 (Step 3a): Hybrid Mode — deterministic baseline coverage + Gemini prioritization."""
    started = time.perf_counter()
    run_id = state["run_id"]
    store = ArtifactStore()
    profile = store.load_json(state["artifact_paths"]["profile"])
    summary = state["schema_summary"]
    valid_cols = {c["name"] for c in summary["columns"]}

    # Always compute the exhaustive deterministic safety floor
    baseline_ops = build_heuristic_cleaning_plan(profile)

    llm = None if state.get("execution_mode") == "computed_only" else get_llm(temperature=0.0)
    used_llm = False
    llm_error: str | None = None
    plan: CleaningPlan

    if llm is not None:
        try:
            actions_list = ", ".join(sorted(ALLOWED_ACTIONS))
            baseline_preview = [
                {"action": op.action, "column": op.column, "reason": op.reason}
                for op in baseline_ops
            ]
            prompt = (
                "You are a senior data cleaning specialist running in HYBRID MODE on a real-world dataset.\n"
                "You are given BOTH the schema summary and an exhaustive deterministic baseline plan.\n"
                f"Use ONLY these allowed actions: {actions_list}.\n"
                "Rules:\n"
                "- Review every baseline operation and keep, refine, or adjust its strategy "
                "(e.g., median vs mean imputation, or mark low-impact ops like outlier clipping as approved=False).\n"
                "- Explain clearly in domain terms WHY each operation helps.\n"
                "- Never invent column names.\n"
                "- Prefer median imputation for skewed numeric columns (|skew| >= 1).\n"
                "- Standardize disguised nulls, cast numeric/datetime strings, and handle infinities.\n\n"
                f"Schema summary:\n{json.dumps(summary, indent=2)}\n\n"
                f"Deterministic baseline plan ({len(baseline_preview)} ops):\n"
                f"{json.dumps(baseline_preview, indent=2)}"
            )
            raw_plan = invoke(llm, CleaningPlan, prompt)
            validated_llm_ops = validate_cleaning_operations(raw_plan.operations, valid_cols)

            seen = set()
            dropped = {op.column for op in validated_llm_ops if op.action == "drop_column"}
            if len(validated_llm_ops) != len(raw_plan.operations) or dropped == valid_cols:
                raise Rejected()
            for op in validated_llm_ops:
                key = (op.column, _op_category(op.action))
                if key in seen or (op.column in dropped and op.action != "drop_column"):
                    raise Rejected()
                seen.add(key)
                if op.params and (op.action != "normalize_case" or set(op.params) != {"case"}
                                  or op.params["case"] not in ("lower", "title")):
                    raise Rejected()
                if op.action == "drop_column":
                    op.approved = False

            if validated_llm_ops or not baseline_ops:
                merged_ops, restored_crit, restored_opt = _merge_hybrid_plan(
                    validated_llm_ops, baseline_ops
                )
                extra_note = ""
                if restored_crit or restored_opt:
                    extra_note = (
                        f" (Hybrid coverage restored {restored_crit} critical integrity "
                        f"and {restored_opt} optional review items.)"
                    )
                plan = CleaningPlan(
                    summary=f"{raw_plan.summary}{extra_note}",
                    operations=merged_ops,
                )
                used_llm = True
            else:
                plan = CleaningPlan(
                    summary=f"Proposed {len(baseline_ops)} cleaning operations based on data profiling rules.",
                    operations=baseline_ops,
                )
        except Exception as exc:
            llm_error = fallback_reason(exc)
            plan = CleaningPlan(
                summary=f"Proposed {len(baseline_ops)} cleaning operations based on data profiling rules.",
                operations=baseline_ops,
            )
    else:
        plan = CleaningPlan(
            summary=f"Proposed {len(baseline_ops)} cleaning operations based on data profiling rules.",
            operations=baseline_ops,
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

    messages = list(state.get("agent_messages", []))
    send(messages, "propose_cleaning", "supervisor", "result", "Cleaning proposal ready.")
    send(messages, "supervisor", "user", "request", f"Review {len(plan_dicts)} cleaning operations.")
    return {
        "agent_messages": messages,
        "current_task": "propose_cleaning",
        "next_task": "cleaning_approval",
        "completed": [*state["completed"], "propose_cleaning"],
        "attempts": {**state["attempts"], "propose_cleaning": 1},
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

    if not state.get("cleaning_approved"):
        raise ValueError("Cleaning requires approval")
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
