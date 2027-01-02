from typing import Any, Literal, TypedDict
from pydantic import BaseModel, Field

CleaningAction = Literal[
    "drop_duplicates",
    "standardize_nulls",
    "replace_inf_with_nan",
    "normalize_strings",
    "normalize_case",
    "cast_numeric",
    "cast_datetime",
    "drop_column",
    "impute_numeric_mean",
    "impute_numeric_median",
    "impute_numeric_zero",
    "impute_categorical_mode",
    "impute_categorical_unknown",
    "clip_outliers_iqr",
]


class CleaningOperation(BaseModel):
    """A single deterministic cleaning step proposed by Agent 2."""

    id: str = Field(..., description="Unique operation identifier, e.g., op_1")
    action: CleaningAction
    column: str | None = Field(
        default=None,
        description="Target column name (None for table-level ops like drop_duplicates)",
    )
    reason: str = Field(..., description="Why this operation is recommended")
    approved: bool = Field(default=True, description="Whether the user approved this op")
    params: dict[str, Any] = Field(default_factory=dict)


class CleaningPlan(BaseModel):
    """Structured cleaning plan awaiting HITL Gate 1 confirmation."""

    summary: str
    operations: list[CleaningOperation] = Field(default_factory=list)


class ProfileInsight(BaseModel):
    """Structured schema interpretation produced by Agent 1 (Gemini)."""

    overview: str
    quality_concerns: list[str] = Field(default_factory=list)
    id_or_leakage_columns: list[str] = Field(default_factory=list)
    candidate_target_columns: list[str] = Field(default_factory=list)


class StatisticalSummaryInsight(BaseModel):
    """Structured interpretation produced by Agent 3 (EDA & Stats)."""

    overview: str
    key_patterns: list[str] = Field(default_factory=list)
    notable_tests: list[str] = Field(default_factory=list)


class ChartCaption(BaseModel):
    """Title and analytical caption produced by Agent 4 (Visualization)."""

    chart_id: str
    title: str
    caption: str


class VisualizationPlan(BaseModel):
    """Structured chart captions returned by Agent 4."""

    captions: list[ChartCaption] = Field(default_factory=list)


class FinalInsightsReport(BaseModel):
    """Grounded insights and recommendations produced by Agent 5."""

    executive_summary: str
    key_insights: list[str] = Field(default_factory=list)
    anomalies_and_risks: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)


TaskType = Literal["binary_cls", "multiclass_cls", "regression", "clustering"]


class MlSpec(BaseModel):
    """Structured ML problem specification awaiting HITL Gate 2 confirmation."""

    goal: str
    task_type: TaskType
    target_column: str | None = None
    metric: str
    cv_folds: int = Field(default=5, ge=2, le=10)
    speed_preset: Literal["fast", "balanced", "thorough"] = "balanced"
    excluded_columns: list[str] = Field(default_factory=list)
    reasoning: str = ""
    confirmed: bool = False


class AutoMlExplanation(BaseModel):
    """Plain-English leaderboard commentary produced by Agent 7."""

    summary: str
    winner_rationale: str
    overfitting_notes: list[str] = Field(default_factory=list)
    next_steps: list[str] = Field(default_factory=list)


class TuningInsight(BaseModel):
    """Plain-English tuning & explainability narrative produced by Agent 8."""

    summary: str
    improvement_analysis: str
    top_drivers_narrative: list[str] = Field(default_factory=list)
    bias_or_leakage_notes: list[str] = Field(default_factory=list)


class RunState(TypedDict, total=False):
    """Compact shared state passed across LangGraph agents (never holds raw CSV rows)."""

    run_id: str
    dataset_name: str
    stage: str

    objective: str
    allow_cloud_analysis: bool
    execution_plan: dict[str, Any]
    agent_messages: list[dict[str, Any]]
    attempts: dict[str, int]
    completed: list[str]
    current_task: str
    next_task: str
    execution_mode: str
    approved_ml_spec: dict[str, Any] | None
    caption_mismatch: bool

    # File pointers in ArtifactStore
    raw_upload_path: str
    raw_data_path: str
    clean_data_path: str | None
    artifact_paths: dict[str, str]
    ingestion_meta: dict[str, Any]

    # Compact summaries safe for LLM context
    schema_summary: dict[str, Any]
    profile_insight: dict[str, Any] | None
    cleaning_plan: list[dict[str, Any]]
    cleaning_plan_summary: str | None
    cleaning_approved: bool
    cleaning_log: list[dict[str, Any]]

    # Slice 3 analytics summaries (heavy arrays live in artifacts/)
    eda_summary: dict[str, Any] | None
    stats_insight: dict[str, Any] | None
    charts_meta: list[dict[str, Any]]
    insights: dict[str, Any] | None
    grounding_check: dict[str, Any] | None

    # HITL & observability
    hitl_pending: dict[str, Any] | None
    errors: list[dict[str, Any]]
    trace: list[dict[str, Any]]
