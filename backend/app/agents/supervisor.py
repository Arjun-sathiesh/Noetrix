"""Dispatch planned tasks and bound every critic-driven revision."""
import json
from typing import Literal

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel

from app.agents import critics
from app.agents.automl_agent import run_automl_agent, frame_ml_problem
from app.agents.tuning_explain_agent import run_tuning_agent
from app.agents.guardrails import Rejected, fallback_reason, invoke
from app.agents.planner import after_cleaning, plan_analysis, send
from app.core.artifacts import ArtifactStore
from app.core.llm import get_llm
from app.core.state import RunState
from app.core.jobs import run_task

class Decision(BaseModel):
    action: Literal["standard", "computed_only", "strict", "retry", "escalate"]
    rationale: str


def decide(state, plan, messages, task, issue=None):
    """The graph owns routing. Gemini may select only a legal execution mode."""
    allowed = ["retry", "escalate"] if issue else ["standard", "computed_only"]
    if not issue and task == "eda_and_stats" and plan["tests"]:
        allowed.append("strict")
    attempt = state["attempts"].get(task, 0) + 1
    llm = get_llm()
    if llm is not None:
        try:
            context = {
                "task": task, "allowed": allowed, "issue": issue, "plan": plan,
                "recent_findings": [m["detail"] for m in messages if m["kind"] in
                                    ("warning", "revision")][-5:],
                "schema": state["schema_summary"]["columns"][:40],
                "attempts": state["attempts"],
                "eda_summary": state.get("eda_summary"),
                "charts_created": len(state.get("charts_meta", [])),
            }
            choice = invoke(llm, Decision, [
                SystemMessage(content=(
                    "Supervise the next task. Pick one allowed action and give a short reason. "
                    "Prefer standard execution. Use strict to prefilter invalid or sparse tests, "
                    "computed_only to avoid unreliable generated narratives. On failure prefer "
                    "retry with deterministic tools, escalate only if recovery is unsafe.")),
                HumanMessage(content=json.dumps(context)),
            ])
            if choice.action not in allowed or len(choice.rationale) > 400:
                raise Rejected()
            send(messages, "supervisor", task, "delegate",
                 f"Gemini selected {choice.action}. {choice.rationale}", attempt)
            return choice.action
        except Exception as exc:
            send(messages, "supervisor", task, "warning", fallback_reason(exc), attempt)
    send(messages, "supervisor", task, "delegate", f"Local rules selected {allowed[0]}.", attempt)
    return allowed[0]


def supervise(state: RunState):
    task = state.get("current_task")
    plan = state["execution_plan"]
    attempts = dict(state["attempts"])
    completed = list(state["completed"])
    messages = list(state["agent_messages"])
    update = {"attempts": attempts, "agent_messages": messages, "completed": completed}
    if task is None:
        return delegate_next(state, plan, update)
    if task == "user_approval":
        if not state.get("cleaning_approved") or "propose_cleaning" not in completed:
            raise ValueError("Missing cleaning approval or proposal")
        send(messages, "user", "supervisor", "approve", "Cleaning selections confirmed.")
        send(messages, "supervisor", "apply_cleaning", "delegate",
             "Apply approved operations only.", attempts.get("apply_cleaning", 0) + 1)
        return {**update, "next_task": "apply_cleaning", "execution_mode": "computed_only"}
    attempt = attempts.get(task, 0) + 1
    attempts[task] = attempt
    if task == "profile":
        completed.append(task)
        send(messages, "supervisor", "planner", "request", "Refine strategy using full profile.")
        update["execution_plan"] = plan_analysis(state, messages)
        return delegate_next(state, update["execution_plan"], update)

    critic = "data_quality_critic" if task == "apply_cleaning" else "analysis_critic"
    review = {
        "apply_cleaning": "Review cleaning results for data loss and failed operations.",
        "eda_and_stats": "Review statistical validity and significance.",
        "visualization": "Review chart completeness, axes and numerical captions.",
        "insight_and_report": "Review the executive summary and numerical grounding.",
    }[task]
    send(messages, task, critic, "validate", review, attempt)
    if task == "apply_cleaning":
        df = ArtifactStore().load_parquet(state["clean_data_path"])
        rejected, warnings = critics.data_quality(state, df)
        for warning in warnings:
            send(messages, critic, "supervisor", "warning", warning, attempt)
        issue = "; ".join(dict.fromkeys(rejected.values()))
        if not issue:
            revised = after_cleaning(state, df)
            if revised != plan:
                send(messages, "planner", "supervisor", "replan", revised["basis"])
                update["execution_plan"] = plan = revised
    else:
        issue = critics.analysis(state)

    context = {**state, "attempts": attempts}
    if issue:
        send(messages, critic, task, "revision", issue, attempt)
        spent = sum(n - 1 for n in attempts.values())
        exhausted = attempt > plan["retry_limit"] or spent >= plan["revision_budget"]
        escalate = (not exhausted and task != "apply_cleaning"
                    and decide(context, plan, messages, task, issue) == "escalate")
        if exhausted or escalate:
            send(messages, "supervisor", "user", "error", "Review required. " + issue, attempt)
            paths = dict(state["artifact_paths"])
            for key in {"apply_cleaning": [], "eda_and_stats": ["eda","stats_tests"],
                        "visualization": ["charts"], "insight_and_report": ["report_html","report_md","insights"]}[task]:
                paths.pop(key, None)
            update.update(stage="review_required", next_task="end", artifact_paths=paths,
                          hitl_pending={"gate": "review_required", "message": issue},
                          errors=[*state.get("errors", []), {"agent": critic, "message": issue}])
            if task == "apply_cleaning":
                update.update(clean_data_path=None, cleaning_approved=False)
            if task == "eda_and_stats":
                update.update(eda_summary=None, stats_insight=None)
            if task == "visualization":
                update.update(charts_meta=[])
            if task == "insight_and_report":
                update.update(insights=None)
            return update
        if task == "apply_cleaning":
            ops = [{**op, "approved": False, "reason": rejected[op["id"]]}
                   if op["id"] in rejected else op for op in state["cleaning_plan"]]
            send(messages, "cleaning", "user", "request", "Review revised operations. " + issue)
            update.update(next_task="review_cleaning", cleaning_plan=ops,
                          cleaning_plan_summary="Unsafe operations disabled. " + issue,
                          clean_data_path=None, cleaning_approved=False)
        else:
            send(messages, "supervisor", task, "replan", "Retry with deterministic tools. " + issue, attempt+1)
            update["next_task"] = task
        return update

    completed.append(task)
    send(messages, critic, "supervisor", "approve", f"Checks passed for {task}.", attempt)
    return delegate_next(context, plan, update)


def delegate_next(context, plan, update):
    completed = update["completed"]
    messages = update["agent_messages"]
    for step in plan["tasks"]:
        if step["agent"] in completed:
            continue
        if not set(step["requires"]).issubset(completed):
            raise ValueError("Unmet plan dependency")
        update["execution_mode"] = decide(context, plan, messages, step["agent"])
        update["next_task"] = step["agent"]
        return update
    send(messages, "supervisor", "user", "result", "Analytics complete. Report available.")
    return {**update, "next_task": "end"}


def review_cleaning(state: RunState):
    store = ArtifactStore()
    store.save_json(state["run_id"], "cleaning_plan.json",
                    {"summary": state["cleaning_plan_summary"], "operations": state["cleaning_plan"]})
    return {"stage": "awaiting_cleaning_approval",
            "hitl_pending": {"gate": "cleaning_approval", "message": state["cleaning_plan_summary"],
                             "operations_count": len(state["cleaning_plan"])}}


def supervise_ml(state, messages, task, df, *, goal=None, spec=None, **options):
    """Dispatch explicit user requests without advancing a paused analytics graph."""
    if task not in {"automl_propose", "automl", "tuning"}:
        raise ValueError("Unknown ML task")
    plan = state["execution_plan"]
    try:
        if task == "automl_propose":
            send(messages, "user", "supervisor", "request", "Frame ML goal.")
            context = {**plan, "ml_goal": goal}
        else:
            if task == "automl" and spec.get("confirmed") is not True:
                raise ValueError("Review and explicitly approve ML settings before training.")
            detail = f"{spec['task_type']} using {spec['metric']}"
            send(messages, "user", "supervisor", "approve", detail)
            critics.check_ml(df, spec)
            context = {**plan, "ml_task": detail}
        actor = "automl" if task == "automl_propose" else task
        mode = decide(state, context, messages, actor)
        computed = mode == "computed_only"
        if task == "automl_propose":
            spec, trace = frame_ml_problem(goal, state["schema_summary"], computed_only=computed)
            send(messages, "automl", "ml_critic", "validate", "Check proposed settings for target copies.")
            copies = critics.leakage_columns(df, spec)
            if copies:
                send(messages, "ml_critic", "automl", "revision", "Exclude target copies: " + ", ".join(copies))
                spec["excluded_columns"] = list(dict.fromkeys(spec["excluded_columns"] + copies))
            send(messages, "supervisor", "user", "request", "Confirm target, exclusions and metric.")
            return spec, trace

        if task == "tuning":
            options["run_id"] = state["run_id"]
        module, function = ("app.agents.automl_agent", "run_automl_agent") if task == "automl" else (
            "app.agents.tuning_explain_agent", "run_tuning_agent")
        result, insight, trace = run_task(module, function, df, spec, computed_only=computed, **options)
        send(messages, task, "ml_critic", "validate", detail)
        warning = critics.evaluate_ml(result)
        send(messages, "ml_critic", "supervisor", "warning" if warning else "approve",
             warning or "Score checks passed for " + detail)
        result["quality_warning"] = warning
        return result, insight, trace
    except ValueError as exc:
        send(messages, "supervisor", "user", "error", str(exc))
        raise
