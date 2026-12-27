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

export interface RunState {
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
}
