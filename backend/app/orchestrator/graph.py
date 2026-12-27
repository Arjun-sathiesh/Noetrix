from functools import lru_cache
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph

from app.agents.cleaning_agent import apply_cleaning_node, propose_cleaning_node
from app.agents.profiler_agent import ingest_and_profile_node
from app.core.state import RunState


def build_noetrix_graph(checkpointer=None):
    """
    LangGraph orchestrator for Slice 1 (Steps 1-3):
      START -> ingest_and_profile -> propose_cleaning -> [HITL Gate 1] -> apply_cleaning -> END
    """
    builder = StateGraph(RunState)

    builder.add_node("ingest_and_profile", ingest_and_profile_node)
    builder.add_node("propose_cleaning", propose_cleaning_node)
    builder.add_node("apply_cleaning", apply_cleaning_node)

    builder.add_edge(START, "ingest_and_profile")
    builder.add_edge("ingest_and_profile", "propose_cleaning")
    builder.add_edge("propose_cleaning", "apply_cleaning")
    builder.add_edge("apply_cleaning", END)

    return builder.compile(
        checkpointer=checkpointer or MemorySaver(),
        interrupt_before=["apply_cleaning"],
    )


@lru_cache
def get_orchestrator():
    return build_noetrix_graph()
