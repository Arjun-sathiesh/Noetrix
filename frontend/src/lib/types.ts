export type CleaningAction =
  | "drop_duplicates"
  | "standardize_nulls"
  | "replace_inf_with_nan"
  | "normalize_strings"
  | "normalize_case"
  | "cast_numeric"
  | "cast_datetime"
  | "drop_column"
  | "impute_numeric_mean"
  | "impute_numeric_median"
  | "impute_numeric_zero"
  | "impute_categorical_mode"
  | "impute_categorical_unknown"
  | "clip_outliers_iqr";

export interface CleaningOperation {
  id: string;
  action: CleaningAction;
  column: string | null;
  reason: string;
  approved: boolean;
  params: Record<string, unknown>;
}

export interface CleaningLogEntry {
  id: string;
  action: string;
  column: string | null;
  status: "applied" | "skipped_by_user" | "skipped_missing_column" | "error";
  detail?: string;
  rows_removed?: number;
}

export interface QualityFlag {
  column: string | null;
  issue: string;
  detail: string;
}

export interface ColumnProfile {
  name: string;
  dtype: string;
  role: string;
  missing_count: number;
  missing_pct: number;
  disguised_nulls: number;
  n_unique: number;
  is_constant: boolean;
  is_all_null: boolean;
  inf_count?: number;
  min?: number | null;
  max?: number | null;
  mean?: number | null;
  median?: number | null;
  std?: number | null;
  skewness?: number | null;
  iqr_outliers?: number;
  top_values?: Record<string, number>;
  has_whitespace_issues?: boolean;
  has_mixed_case_duplicates?: boolean;
}

export interface ProfileArtifact {
  row_count: number;
  column_count: number;
  duplicate_rows: number;
  memory_mb: number;
  columns: ColumnProfile[];
  quality_flags: QualityFlag[];
  candidate_targets: string[];
  sample_rows: Record<string, string | number | boolean | null>[];
}

export interface ProfileInsight {
  overview: string;
  quality_concerns: string[];
  id_or_leakage_columns: string[];
  candidate_target_columns: string[];
}

export interface TraceEntry {
  agent: string;
  stage: string;
  used_llm: boolean;
  duration_ms: number;
  llm_fallback_reason?: string;
}

export interface NumericSummary {
  column: string;
  count: number;
  mean: number | null;
  std: number | null;
  min: number | null;
  q25: number | null;
  median: number | null;
  q75: number | null;
  max: number | null;
  iqr: number | null;
  skewness: number | null;
  kurtosis: number | null;
  zeros: number;
  negatives: number;
}

export interface CorrelationPair {
  col_a: string;
  col_b: string;
  pearson_r: number | null;
  spearman_r: number | null;
  strength: string;
  direction: string;
}

export interface EdaArtifact {
  row_count: number;
  column_count: number;
  numeric_columns: string[];
  categorical_columns: string[];
  datetime_columns: string[];
  numeric_summary: NumericSummary[];
  categorical_summary: {
    column: string;
    count: number;
    n_unique: number;
    dominant_value: string;
    dominant_pct: number | null;
    top_values: Record<string, number>;
    other_count: number;
  }[];
  correlations: {
    columns: string[];
    pearson: Record<string, Record<string, number | null>>;
    spearman: Record<string, Record<string, number | null>>;
    strong_pairs: CorrelationPair[];
  };
}

export interface HypothesisTestResult {
  test: string;
  categorical?: string;
  numeric?: string;
  col_a?: string;
  col_b?: string;
  statistic: number | null;
  p_value: number | null;
  significant: boolean;
  effect_size: number | null;
  effect_metric: string;
  effect_label: string;
  note: string;
}

export interface NormalityTestResult {
  test: string;
  column: string;
  n: number;
  statistic: number | null;
  p_value: number | null;
  is_normal: boolean;
  significant: boolean;
  note: string;
}

export interface StatsTestsArtifact {
  alpha: number;
  summary: {
    total_tests: number;
    significant_group_or_assoc_findings: number;
    non_normal_columns: number;
  };
  normality_tests: NormalityTestResult[];
  ttest_results: HypothesisTestResult[];
  anova_results: HypothesisTestResult[];
  chi2_results: HypothesisTestResult[];
}

export interface ChartItem {
  id: string;
  title: string;
  chart_type: string;
  category?: string;
  caption: string;
  figure: {
    data: Record<string, unknown>[];
    layout: Record<string, unknown>;
  };
}

export interface DashboardSlicer {
  column: string;
  n_unique: number;
  options: { value: string; count: number }[];
}

export interface DashboardMeta {
  run_id: string;
  dataset_name: string;
  total_rows: number;
  total_columns: number;
  numeric_columns: string[];
  all_columns: string[];
  slicers: DashboardSlicer[];
}

export interface DashboardSnapshot {
  total_rows: number;
  filtered_rows: number;
  pct_of_total: number;
  sampled_for_speed?: boolean;
  numeric_kpis: {
    column: string;
    mean: number | null;
    median: number | null;
    total: number | null;
  }[];
  significant_tests: number;
  strong_correlations: number;
  charts: ChartItem[];
}

export type MlTaskType =
  "binary_cls" | "multiclass_cls" | "regression" | "clustering";
export type MlSpeedPreset = "fast" | "balanced" | "thorough";

export interface MlSpec {
  goal: string;
  task_type: MlTaskType;
  target_column: string | null;
  metric: string;
  cv_folds: number;
  speed_preset?: MlSpeedPreset;
  excluded_columns: string[];
  reasoning: string;
  confirmed: boolean;
}

export interface LeaderboardEntry {
  key: string;
  name: string;
  family: string;
  library: string;
  primary_metric: string;
  cv_score: number | null;
  train_score: number | null;
  overfit_gap: number | null;
  metrics: Record<string, number | null>;
  fit_time_ms: number;
  overfitting_warning: boolean;
  artifact_file: string;
}

export interface AutoMlResponse {
  ml_spec: MlSpec;
  results: {
    task_type: MlTaskType;
    target_column: string | null;
    primary_metric: string;
    higher_is_better: boolean;
    cv_folds_used?: number;
    speed_preset?: MlSpeedPreset;
    rows_used: number;
    total_available_rows?: number;
    winner_refit_rows?: number;
    sampled_for_speed?: boolean;
    features_used: { numeric: string[]; categorical: string[] };
    elbow_k_values?: number[];
    elbow_curve?: {
      k: number;
      inertia: number | null;
      elbow_distance: number | null;
      selected: boolean;
    }[];
    best_model: LeaderboardEntry | null;
    quality_warning?: string | null;
    leaderboard: LeaderboardEntry[];
    skipped_models: { model: string; reason: string }[];
  };
  explanation: {
    summary: string;
    winner_rationale: string;
    overfitting_notes: string[];
    next_steps: string[];
  };
}

export interface FeatureImportanceItem {
  feature: string;
  importance: number;
  std: number;
}

export interface TuningResponse {
  results: {
    model_key: string;
    model_name: string;
    task_type: MlTaskType;
    primary_metric: string;
    higher_is_better: boolean;
    n_trials_completed: number;
    cv_folds_used: number;
    tune_rows: number;
    refit_total_rows: number;
    baseline_score: number | null;
    quality_warning?: string | null;
    tuned_cv_score: number | null;
    tuned_train_score: number | null;
    davies_bouldin?: number | null;
    cluster_sizes?: Record<string, number>;
    score_delta: number | null;
    improved: boolean;
    best_params: Record<string, string | number | boolean | null>;
    class_weight_selected: string | null;
    trial_history: {
      trial: number;
      score: number | null;
      params: Record<string, unknown>;
    }[];
    explainability_method: string;
    feature_importance: FeatureImportanceItem[];
    duration_ms: number;
  };
  insight: {
    summary: string;
    improvement_analysis: string;
    top_drivers_narrative: string[];
    bias_or_leakage_notes: string[];
  };
}

export interface ChartsArtifact {
  charts: ChartItem[];
}

export interface GroundingCheck {
  numbers_checked: number;
  numbers_verified: number;
  unverified_numbers: string[];
  grounding_score_pct: number;
}

export interface FinalInsights {
  executive_summary: string;
  key_insights: string[];
  anomalies_and_risks: string[];
  limitations: string[];
  recommendations: string[];
}

export interface InsightsArtifact {
  insights: FinalInsights;
  grounding_check: GroundingCheck;
}

export interface RunState {
  allow_cloud_analysis?: boolean;
  execution_plan?: {
    basis: string;
    objective: string;
    tasks: { agent: string; tool: string; requires: string[] }[];
    retry_limit: number;
    revision_budget: number;
  };
  attempts?: Record<string, number>;
  completed?: string[];
  agent_messages?: {
    sender: string;
    receiver: string;
    kind: string;
    detail: string;
    attempt: number;
  }[];
  run_id: string;
  dataset_name: string;
  stage: string;
  raw_upload_path: string;
  raw_data_path: string;
  clean_data_path?: string | null;
  artifact_paths: Record<string, string>;
  ingestion_meta?: {
    format?: string;
    encoding?: string;
    delimiter?: string;
    renamed_headers?: number;
    empty_rows_dropped?: number;
    sheets?: string[];
    selected_sheet?: string;
  };
  schema_summary: {
    row_count: number;
    column_count: number;
    duplicate_rows: number;
    columns: ColumnProfile[];
    quality_flags: QualityFlag[];
    candidate_targets: string[];
  };
  profile_insight?: ProfileInsight | null;
  cleaning_plan: CleaningOperation[];
  cleaning_plan_summary?: string | null;
  cleaning_approved: boolean;
  cleaning_log?: CleaningLogEntry[];
  eda_summary?: {
    row_count: number;
    column_count: number;
    strong_pairs_count: number;
    total_tests: number;
    significant_findings: number;
  } | null;
  stats_insight?: {
    overview: string;
    key_patterns: string[];
    notable_tests: string[];
  } | null;
  charts_meta?: {
    id: string;
    title: string;
    chart_type: string;
    caption: string;
  }[];
  insights?: FinalInsights | null;
  grounding_check?: GroundingCheck | null;
  hitl_pending?: {
    gate: string;
    message: string;
    operations_count: number;
  } | null;
  trace: TraceEntry[];
}

export interface HealthStatus {
  status: string;
  llm_provider: string;
  gemini_model: string;
  llm_configured: boolean;
  google_oauth_configured?: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  auth_provider: "password" | "google";
  avatar_url?: string | null;
  created_at: string;
}

export interface RunHistoryItem {
  run_id: string;
  dataset_name: string;
  stage: string;
  row_count: number;
  column_count: number;
  has_dashboard: boolean;
  has_automl: boolean;
  has_tuning: boolean;
  created_at: string;
  updated_at: string;
}
