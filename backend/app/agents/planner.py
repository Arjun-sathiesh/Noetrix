"""Gemini selects priorities within a locally compiled execution plan."""
import json
from typing import Literal

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel

from app.agents.guardrails import Rejected, fallback_reason, invoke
from app.core.llm import get_llm
from app.core.state import RunState

Objective = Literal["full", "visual", "statistical"]


class Message(BaseModel):
    sender: str
    receiver: str
    kind: Literal["delegate", "result", "validate", "revision", "approve",
                  "warning", "error", "request", "replan"]
    detail: str
    attempt: int = 1


def send(messages, sender, receiver, kind, detail, attempt=1):
    messages.append(Message(sender=sender, receiver=receiver, kind=kind,
                            detail=detail, attempt=attempt).model_dump())


def has_revision(state: RunState, agent: str) -> bool:
    """Only an addressed supervisor directive can switch a worker to recovery mode."""
    return any(m["kind"] == "replan" and m["receiver"] == agent
               and m["sender"] == "supervisor" for m in state.get("agent_messages", []))


def make_plan(state: RunState, df=None):
    summary = state["schema_summary"]
    objective = state.get("objective", "full")
    rows = len(df) if df is not None else summary["row_count"]
    width = len(df.columns) if df is not None else summary["column_count"]
    if df is None:
        numeric = sum(c["role"] in ("numeric", "numeric_string") for c in summary["columns"])
    else:
        numeric = len(df.select_dtypes(include="number").columns)
    tests = rows >= 3 and objective != "visual" and (numeric > 0 or width >= 2)
    charts = rows >= 2 and width > 0 and objective != "statistical"
    limit = 8 if rows * width > 2_000_000 else 20
    tasks = [
        {"agent": "profile", "tool": "profile_dataframe", "requires": []},
        {"agent": "propose_cleaning", "tool": "build_cleaning_plan", "requires": ["profile"]},
        {"agent": "apply_cleaning", "tool": "apply_cleaning_plan",
         "requires": ["propose_cleaning", "user_approval"]},
        {"agent": "eda_and_stats", "tool": "compute_eda" + (" + run_statistical_tests" if tests else ""),
         "requires": ["apply_cleaning"]},
    ]
    if charts:
        tasks.append({"agent": "visualization", "tool": "build_charts", "requires": ["eda_and_stats"]})
    tasks.append({"agent": "insight_and_report", "tool": "render_report",
                  "requires": ["eda_and_stats"] + (["visualization"] if charts else [])})
    return {"objective": objective, "tasks": tasks, "tests": tests,
            "max_charts": limit if charts else 0, "retry_limit": 1, "revision_budget": 3,
            "basis": f"{rows:,} rows, {width} columns, {numeric} numeric. "
                     + ("Eligible statistical tests. " if tests else "Descriptive analysis only. ")
                     + (f"Up to {limit} charts." if charts else "No automatic charts.")}


class Strategy(BaseModel):
    priority_columns: list[str]
    focus: Literal["distributions", "relationships", "quality", "segments"]
    max_charts: int
    rationale: str


def apply_strategy(plan, strategy):
    return {**plan, "strategy": strategy.model_dump(),
            "max_charts": strategy.max_charts,
            "basis": plan["basis"].replace(f"Up to {plan['max_charts']} charts",
                                           f"Up to {strategy.max_charts} charts")
                     + f" Focus on {strategy.focus}. Prioritize {', '.join(strategy.priority_columns)}. "
                     + strategy.rationale}


def after_cleaning(state, df):
    plan = make_plan(state, df)
    prior = state["execution_plan"].get("strategy")
    if not prior:
        return plan
    strategy = Strategy.model_validate(prior)
    strategy.priority_columns = [c for c in strategy.priority_columns if c in df]
    if not strategy.priority_columns:
        return plan
    if strategy.priority_columns != prior["priority_columns"]:
        strategy.rationale = "Priorities adjusted after cleaning removed columns."
    strategy.max_charts = min(plan["max_charts"], strategy.max_charts or plan["max_charts"])
    return apply_strategy(plan, strategy)


def plan_analysis(state, messages):
    plan = make_plan(state)
    llm = get_llm()
    source = "Local rules"
    if llm is not None:
        try:
            summary = state["schema_summary"]
            columns = [c["name"] for c in summary["columns"]]
            strategy = invoke(llm, Strategy, [
                SystemMessage(content=(
                    "Plan the requested analysis. Prioritize 1 to 6 distinct existing columns "
                    "for limited tests and charts. Select the most useful focus and briefly justify "
                    "it using the schema. Choose a chart count from 1 to the supplied cap, "
                    "or zero if charts are disabled. Never change the objective.")),
                HumanMessage(content=json.dumps({"schema": summary, "constraints": plan})),
            ])
            priority = strategy.priority_columns
            if (not 1 <= len(priority) <= 6 or len(set(priority)) != len(priority)
                    or set(priority) - set(columns) or len(strategy.rationale) > 500
                    or not int(bool(plan["max_charts"])) <= strategy.max_charts <= plan["max_charts"]):
                raise Rejected()
            plan = apply_strategy(plan, strategy)
            source = "Gemini"
        except Exception as exc:
            send(messages, "planner", "supervisor", "warning", fallback_reason(exc))
    send(messages, "planner", "supervisor", "result", f"{source}. {plan['basis']}")
    return plan


def planner_node(state: RunState):
    messages = []
    send(messages, "ingestion", "planner", "request", "Plan from preliminary schema.")
    plan = plan_analysis(state, messages)
    return {"execution_plan": plan, "agent_messages": messages, "attempts": {}, "completed": []}
