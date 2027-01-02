"""Independent checks on computed artifacts, with no external model calls."""
import math
import re

import pandas as pd

from app.core.artifacts import ArtifactStore


def data_quality(state, df):
    """Return unsafe operation IDs and advisory findings separately."""
    raw = ArtifactStore().load_parquet(state["raw_data_path"])
    rejected = {r["id"]: r["status"] for r in state["cleaning_log"]
                if r["status"] in ("error", "skipped_missing_column")}
    warnings = []
    for op in state["cleaning_plan"]:
        if not op["approved"]:
            continue
        col, action = op["column"], op["action"]
        if action == "drop_column" and not len(df.columns):
            rejected[op["id"]] = "Would remove every column"
        if col not in df or col not in raw:
            continue
        if action in ("cast_numeric", "cast_datetime"):
            audit = next((r for r in state["cleaning_log"] if r["id"] == op["id"]), {})
            if audit.get("lost_fraction", 0) > 0.2:
                rejected[op["id"]] = f"Conversion lost over 20% of values in {col}"
        if action.startswith("impute_") and df[col].isna().any():
            rejected[op["id"]] = f"Imputation left missing values in {col}"
        if action.startswith("impute_numeric") or action == "clip_outliers_iqr":
            before = pd.to_numeric(raw[col], errors="coerce").dropna()
            after = pd.to_numeric(df[col], errors="coerce").dropna()
            if len(before) >= 10 and before.std() > 0:
                if after.std() < before.std() * 0.5:
                    warnings.append(f"{col}: spread fell by more than half. Review {action}.")
    # Numeric operations also coerce text, so they can repeat a rejected cast.
    unsafe_columns = {op["column"] for op in state["cleaning_plan"]
                      if op["action"] == "cast_numeric" and op["id"] in rejected}
    for op in state["cleaning_plan"]:
        if op["column"] in unsafe_columns and (
            op["action"].startswith("impute_numeric")
            or op["action"] in ("replace_inf_with_nan", "clip_outliers_iqr")
        ):
            rejected.setdefault(op["id"], f"Requires safe numeric conversion of {op['column']}")
    missing = int(df.isna().sum().sum())
    if missing:
        warnings.append(f"{missing} missing cells remain after approved operations.")
    return rejected, warnings


def analysis(state):
    """One critic reviews the current analysis stage using its relevant checks."""
    checks = {
        "eda_and_stats": _statistics,
        "visualization": _visualization,
        "insight_and_report": _insights,
    }
    task = state.get("current_task")
    if task not in checks:
        raise ValueError(f"Analysis Critic cannot review task {task!r}")
    return checks[task](state)


def _statistics(state):
    store = ArtifactStore()
    results = store.load_json(state["artifact_paths"]["stats_tests"])
    for family in ("normality_tests", "ttest_results", "anova_results", "chi2_results"):
        for item in results[family]:
            p = item.get("p_value")
            if p is None or not 0 <= p <= 1 or item.get("statistic") is None:
                return "Invalid test statistic or probability. Remove invalid tests."
            if item["significant"] != (p < results["alpha"]):
                return "Significance disagrees with alpha. Recompute tests."
            if family == "chi2_results" and item["min_expected"] < 5:
                return "Sparse contingency table. Exclude tests with expected counts below five."


def _visualization(state):
    charts = ArtifactStore().load_json(state["artifact_paths"]["charts"])["charts"]
    seen = set()
    for c in charts:
        if c["id"] in seen or not c["title"].strip() or not c["figure"].get("data"):
            return "Duplicate or incomplete chart. Rebuild with native chart definitions."
        seen.add(c["id"])
        for series in c["figure"]["data"]:
            if series.get("type") == "bar":
                axis = "xaxis" if series.get("orientation") == "h" else "yaxis"
                bounds = c["figure"]["layout"].get(axis, {}).get("range")
                if bounds and not min(bounds) <= 0 <= max(bounds):
                    return "Bar axis excludes zero. Rebuild without a truncated axis."
    if state.get("caption_mismatch"):
        return "Generated chart text changed numeric evidence. Restore computed captions."


def numbers(text):
    return sorted(re.findall(r"(?<!\w)[+-]?\d+(?:[,.]\d+)*%?", text))


def _insights(state):
    if not state["insights"]["executive_summary"].strip():
        return "Missing executive summary. Use the computed summary."
    if state["grounding_check"]["unverified_numbers"]:
        return "Unverified numeric claims. Regenerate from computed evidence."


def leakage_columns(df, spec):
    target = spec.get("target_column")
    if spec["task_type"] == "clustering" or target not in df:
        return []
    y = df[target]
    mask = y.notna()
    if y.nunique() < 2:
        return []
    excluded = set(spec.get("excluded_columns", [])) | {target}
    return [col for col in df if col not in excluded
            and df.loc[mask, col].astype("object").eq(y[mask].astype("object")).fillna(False).all()]


def check_ml(df, spec):
    target = spec.get("target_column")
    if spec["task_type"] != "clustering" and target in df:
        counts = df[target].value_counts()
        if spec["task_type"].endswith("_cls") and (len(counts) < 2 or counts.min() < 2):
            raise ValueError("ML critic: classification requires at least two examples per class.")
    copies = leakage_columns(df, spec)
    if copies:
        raise ValueError("Target leakage: exclude exact target copies before training: " + ", ".join(copies))


def evaluate_ml(result):
    if "leaderboard" in result:
        rows = result["leaderboard"]
        if not rows or any(r.get("cv_score") is None or not math.isfinite(r["cv_score"]) for r in rows):
            raise ValueError("ML critic: no reliable leaderboard. Review the target, features and metric.")
        flagged = [r["name"] for r in rows if r.get("overfitting_warning")]
        if flagged:
            return "Large training/validation gaps: " + ", ".join(flagged)
        if result.get("cv_folds_used", 5) < 3:
            return "Fewer than three validation folds. Scores may be unstable."
    else:
        score = result.get("tuned_cv_score")
        if score is None or not math.isfinite(score):
            raise ValueError("ML critic: tuning produced no valid score.")
        if result.get("baseline_score") is not None and result.get("improved") is False:
            return "Tuning did not improve validation performance. Keep the baseline."
    return None
