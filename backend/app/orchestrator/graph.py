from functools import lru_cache

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph

from app.agents.cleaning_agent import apply_cleaning_node, propose_cleaning_node
from app.agents.eda_stats_agent import eda_and_stats_node
from app.agents.insight_report_agent import insight_and_report_node
from app.agents.planner import planner_node, send
from app.agents.profiler_agent import ingest_node, profile_node
from app.agents.supervisor import review_cleaning, supervise
from app.agents.visualization_agent import visualization_node
from app.core.state import RunState
from app.core.model_policy import guarded_node


def worker(name, execute):
    def run(state: RunState):
        result = execute(state)
        messages = list(state["agent_messages"])
        send(messages, name, "supervisor", "result", result["stage"],
             state["attempts"].get(name, 0) + 1)
        return {**result, "current_task": name, "agent_messages": messages}
    return run


def cleaning_approval(state: RunState):
    """Only reached on explicit resume after the initial or revised proposal."""
    if state["stage"] != "awaiting_cleaning_approval":
        raise ValueError("Cleaning approval was not requested")
    return {"current_task": "user_approval", "cleaning_approved": True, "hitl_pending": None}


def build_noetrix_graph(checkpointer=None):
    builder = StateGraph(RunState)
    builder.add_node("ingest", ingest_node)
    builder.add_node("planner", guarded_node(planner_node))
    builder.add_node("propose_cleaning", guarded_node(propose_cleaning_node))
    builder.add_node("review_cleaning", review_cleaning)
    builder.add_node("supervisor", guarded_node(supervise))
    builder.add_edge(START, "ingest")
    builder.add_edge("ingest", "planner")
    builder.add_edge("planner", "supervisor")
    builder.add_node("cleaning_approval", cleaning_approval)
    builder.add_edge("propose_cleaning", "cleaning_approval")
    builder.add_edge("review_cleaning", "cleaning_approval")
    builder.add_edge("cleaning_approval", "supervisor")

    actions = {"profile": profile_node, "apply_cleaning": apply_cleaning_node, "eda_and_stats": eda_and_stats_node,
               "visualization": visualization_node, "insight_and_report": insight_and_report_node}
    for name, execute in actions.items():
        builder.add_node(name, guarded_node(worker(name, execute)))
        builder.add_edge(name, "supervisor")
    routes = {name: name for name in actions}
    routes.update(propose_cleaning="propose_cleaning", review_cleaning="review_cleaning", end=END)
    builder.add_conditional_edges("supervisor", lambda state: state["next_task"], routes)
    return builder.compile(checkpointer=checkpointer or MemorySaver(), interrupt_before=["cleaning_approval"])


@lru_cache
def get_orchestrator():
    return build_noetrix_graph()
