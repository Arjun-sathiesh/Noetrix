from functools import lru_cache
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph

from app.agents.cleaning_agent import apply_cleaning_node, propose_cleaning_node
from app.agents.eda_stats_agent import eda_and_stats_node
from app.agents.insight_report_agent import insight_and_report_node
from app.agents.profiler_agent import ingest_and_profile_node
from app.agents.visualization_agent import visualization_node
from app.core.state import RunState


def build_noetrix_graph(checkpointer=None):
    """
    LangGraph orchestrator covering the full 8-step Analytics pipeline:
      START -> ingest_and_profile (1-2)
            -> propose_cleaning (3a)
            -> [HITL Gate 1]
            -> apply_cleaning (3b)
            -> eda_and_stats (4-5)
            -> visualization (6)
            -> insight_and_report (7-8)
            -> END
    """
    builder = StateGraph(RunState)

    builder.add_node("ingest_and_profile", ingest_and_profile_node)
    builder.add_node("propose_cleaning", propose_cleaning_node)
    builder.add_node("apply_cleaning", apply_cleaning_node)
    builder.add_node("eda_and_stats", eda_and_stats_node)
    builder.add_node("visualization", visualization_node)
    builder.add_node("insight_and_report", insight_and_report_node)

    builder.add_edge(START, "ingest_and_profile")
    builder.add_edge("ingest_and_profile", "propose_cleaning")
    builder.add_edge("propose_cleaning", "apply_cleaning")
    builder.add_edge("apply_cleaning", "eda_and_stats")
    builder.add_edge("eda_and_stats", "visualization")
    builder.add_edge("visualization", "insight_and_report")
    builder.add_edge("insight_and_report", END)

    return builder.compile(
        checkpointer=checkpointer or MemorySaver(),
        interrupt_before=["apply_cleaning"],
    )


@lru_cache
def get_orchestrator():
    return build_noetrix_graph()
