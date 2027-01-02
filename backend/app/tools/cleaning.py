from typing import Any
import numpy as np
import pandas as pd

from app.core.state import CleaningOperation
from app.tools.profiling import NULL_SENTINELS

ACTION_EXECUTION_ORDER = {
    "drop_duplicates": 0,
    "standardize_nulls": 1,
    "normalize_strings": 2,
    "normalize_case": 3,
    "cast_numeric": 4,
    "cast_datetime": 5,
    "replace_inf_with_nan": 6,
    "drop_column": 7,
    "impute_numeric_mean": 8,
    "impute_numeric_median": 8,
    "impute_numeric_zero": 8,
    "impute_categorical_mode": 8,
    "impute_categorical_unknown": 8,
    "clip_outliers_iqr": 9,
}

ALLOWED_ACTIONS = set(ACTION_EXECUTION_ORDER.keys())


def _clean_numeric_series(series: pd.Series) -> pd.Series:
    """Parse currency/comma/percentage formatted strings cleanly to float."""
    if pd.api.types.is_numeric_dtype(series):
        return pd.to_numeric(series, errors="coerce")
    cleaned = (
        series.astype(str)
        .str.strip()
        .str.replace(r"[\$€£₹,\s]", "", regex=True)
        .str.replace(r"%$", "", regex=True)
    )
    return pd.to_numeric(cleaned, errors="coerce")


def validate_cleaning_operations(
    operations: list[CleaningOperation],
    valid_columns: set[str],
) -> list[CleaningOperation]:
    """
    Guardrail for LLM-generated plans: drop hallucinated column names,
    reject invalid actions, assign sequential IDs, and enforce safe order.
    """
    valid_ops: list[CleaningOperation] = []
    for op in operations:
        if op.action not in ALLOWED_ACTIONS:
            continue
        if op.action == "drop_duplicates":
            op.column = None
            valid_ops.append(op)
        elif op.column and op.column in valid_columns:
            valid_ops.append(op)

    valid_ops.sort(key=lambda o: ACTION_EXECUTION_ORDER.get(o.action, 99))
    for i, op in enumerate(valid_ops, start=1):
        op.id = f"op_{i}"
    return valid_ops


def build_heuristic_cleaning_plan(profile: dict[str, Any]) -> list[CleaningOperation]:
    """
    Deterministic fallback cleaning plan generator covering real-world issues
    when no LLM key is configured or if LLM output fails validation.
    """
    ops: list[CleaningOperation] = []

    def add_op(action: str, column: str | None, reason: str, params: dict | None = None) -> None:
        ops.append(
            CleaningOperation(
                id="pending",
                action=action,  # type: ignore[arg-type]
                column=column,
                reason=reason,
                approved=True,
                params=params or {},
            )
        )

    if profile.get("duplicate_rows", 0) > 0:
        add_op(
            "drop_duplicates",
            None,
            f"Remove {profile['duplicate_rows']} exact duplicate rows.",
        )

    valid_cols = {c["name"] for c in profile.get("columns", [])}

    for col in profile.get("columns", []):
        name = col["name"]
        role = col["role"]
        missing_pct = col["missing_pct"]
        disguised_nulls = col.get("disguised_nulls", 0)
        inf_count = col.get("inf_count", 0)

        if col.get("is_all_null"):
            add_op("drop_column", name, "Column is entirely empty / null.")
            continue

        if col.get("is_constant"):
            add_op("drop_column", name, "Constant column provides zero variance.")
            continue

        if disguised_nulls > 0:
            add_op(
                "standardize_nulls",
                name,
                f"Convert {disguised_nulls} placeholder strings (e.g., N/A, -, ?) to proper nulls.",
            )

        if col.get("has_whitespace_issues"):
            add_op(
                "normalize_strings",
                name,
                "Trim leading/trailing whitespace and collapse double spaces.",
            )

        if role == "categorical" and col.get("has_mixed_case_duplicates"):
            add_op(
                "normalize_case",
                name,
                "Standardize casing (title case) to merge inconsistent category spellings.",
                params={"case": "title"},
            )

        if role == "numeric_string":
            add_op(
                "cast_numeric",
                name,
                "Parse currency/comma/percentage formatted text values into numeric.",
            )

        if role == "datetime_string":
            add_op("cast_datetime", name, "Convert date-like strings to datetime.")

        if inf_count > 0:
            add_op(
                "replace_inf_with_nan",
                name,
                f"Replace {inf_count} infinite values with NaN before statistics/imputation.",
            )

        if missing_pct >= 60.0:
            add_op(
                "drop_column",
                name,
                f"Very high missingness ({missing_pct}% missing).",
            )
            continue

        has_effective_nulls = missing_pct > 0 or disguised_nulls > 0 or inf_count > 0
        if has_effective_nulls:
            if role in {"numeric", "boolean_numeric", "numeric_string"}:
                skew = col.get("skewness")
                if skew is not None and abs(skew) >= 1.0:
                    add_op(
                        "impute_numeric_median",
                        name,
                        f"Fill missing numeric values with median (skew={skew}).",
                    )
                else:
                    add_op(
                        "impute_numeric_median" if role == "numeric_string" else "impute_numeric_mean",
                        name,
                        "Fill missing numeric values with central tendency.",
                    )
            elif role == "categorical":
                add_op(
                    "impute_categorical_mode",
                    name,
                    "Fill missing categorical values with most frequent value.",
                )

        if role == "numeric" and col.get("iqr_outliers", 0) > 0:
            add_op(
                "clip_outliers_iqr",
                name,
                f"Cap {col['iqr_outliers']} IQR outliers to [Q1-1.5*IQR, Q3+1.5*IQR] for analytics stability.",
            )

    return validate_cleaning_operations(ops, valid_cols)


def apply_cleaning_plan(
    df: pd.DataFrame,
    operations: list[CleaningOperation],
) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    """Execute only approved deterministic cleaning operations safely with full audit log."""
    cleaned = df.copy()
    audit_log: list[dict[str, Any]] = []

    ordered_ops = sorted(
        operations,
        key=lambda o: ACTION_EXECUTION_ORDER.get(o.action, 99),
    )

    for op in ordered_ops:
        if not op.approved:
            audit_log.append(
                {
                    "id": op.id,
                    "action": op.action,
                    "column": op.column,
                    "status": "skipped_by_user",
                }
            )
            continue

        if op.action == "drop_duplicates":
            before = len(cleaned)
            cleaned = cleaned.drop_duplicates().reset_index(drop=True)
            audit_log.append(
                {
                    "id": op.id,
                    "action": op.action,
                    "column": None,
                    "status": "applied",
                    "rows_removed": before - len(cleaned),
                    "detail": f"removed {before - len(cleaned)} duplicate rows",
                }
            )
            continue

        if op.column is None or op.column not in cleaned.columns:
            audit_log.append(
                {
                    "id": op.id,
                    "action": op.action,
                    "column": op.column,
                    "status": "skipped_missing_column",
                }
            )
            continue

        col = op.column
        converting = op.action in ("cast_numeric", "cast_datetime")
        before_count = int(cleaned[col].count()) if converting else 0
        try:
            if op.action == "drop_column":
                cleaned = cleaned.drop(columns=[col])
                detail = "dropped column"
            elif op.action == "standardize_nulls":
                mask = cleaned[col].notna()
                norm = cleaned.loc[mask, col].astype(str).str.strip().str.lower()
                null_mask = norm.isin(NULL_SENTINELS)
                replaced_count = int(null_mask.sum())
                if replaced_count > 0:
                    target_idx = norm[null_mask].index
                    cleaned.loc[target_idx, col] = np.nan
                detail = f"standardized {replaced_count} placeholder null values"
            elif op.action == "replace_inf_with_nan":
                numeric_s = pd.to_numeric(cleaned[col], errors="coerce")
                inf_count = int(np.isinf(numeric_s.to_numpy(dtype=float, na_value=np.nan)).sum())
                cleaned[col] = numeric_s.replace([np.inf, -np.inf], np.nan)
                detail = f"replaced {inf_count} infinite values with NaN"
            elif op.action == "normalize_strings":
                mask = cleaned[col].notna()
                cleaned.loc[mask, col] = (
                    cleaned.loc[mask, col]
                    .astype(str)
                    .str.strip()
                    .str.replace(r"\s{2,}", " ", regex=True)
                )
                detail = "trimmed whitespace and collapsed repeated spaces"
            elif op.action == "normalize_case":
                case_mode = op.params.get("case", "title")
                mask = cleaned[col].notna()
                s = cleaned.loc[mask, col].astype(str).str.strip()
                cleaned.loc[mask, col] = s.str.lower() if case_mode == "lower" else s.str.title()
                detail = f"normalized text case ({case_mode})"
            elif op.action == "cast_numeric":
                cleaned[col] = _clean_numeric_series(cleaned[col])
                detail = "parsed text values to numeric"
            elif op.action == "cast_datetime":
                cleaned[col] = pd.to_datetime(cleaned[col], errors="coerce", format="mixed")
                detail = "cast to datetime"
            elif op.action == "impute_numeric_mean":
                s = pd.to_numeric(cleaned[col], errors="coerce")
                if s.notna().any():
                    val = float(s.mean())
                    count = int(s.isna().sum())
                    cleaned[col] = s.fillna(val)
                    detail = f"imputed {count} nulls with mean={round(val, 4)}"
                else:
                    detail = "skipped (no valid numeric values)"
            elif op.action == "impute_numeric_median":
                s = pd.to_numeric(cleaned[col], errors="coerce")
                if s.notna().any():
                    val = float(s.median())
                    count = int(s.isna().sum())
                    cleaned[col] = s.fillna(val)
                    detail = f"imputed {count} nulls with median={round(val, 4)}"
                else:
                    detail = "skipped (no valid numeric values)"
            elif op.action == "impute_numeric_zero":
                s = pd.to_numeric(cleaned[col], errors="coerce")
                count = int(s.isna().sum())
                cleaned[col] = s.fillna(0)
                detail = f"imputed {count} nulls with 0"
            elif op.action == "impute_categorical_mode":
                mode_vals = cleaned[col].mode(dropna=True)
                fill_val = mode_vals.iloc[0] if not mode_vals.empty else "Unknown"
                count = int(cleaned[col].isna().sum())
                cleaned[col] = cleaned[col].fillna(fill_val)
                detail = f"imputed {count} nulls with mode={fill_val!r}"
            elif op.action == "impute_categorical_unknown":
                count = int(cleaned[col].isna().sum())
                cleaned[col] = cleaned[col].fillna("Unknown")
                detail = f"imputed {count} nulls with 'Unknown'"
            elif op.action == "clip_outliers_iqr":
                series = pd.to_numeric(cleaned[col], errors="coerce").replace([np.inf, -np.inf], np.nan)
                q1 = series.quantile(0.25)
                q3 = series.quantile(0.75)
                iqr = q3 - q1
                if pd.notna(iqr) and iqr > 0:
                    lower, upper = float(q1 - 1.5 * iqr), float(q3 + 1.5 * iqr)
                    clipped = int(((series < lower) | (series > upper)).sum())
                    cleaned[col] = series.clip(lower=lower, upper=upper)
                    detail = f"clipped {clipped} outliers to [{round(lower, 4)}, {round(upper, 4)}]"
                else:
                    detail = "no clipping needed (IQR=0)"
            else:
                detail = f"unsupported action {op.action}"

            audit_log.append(
                {
                    "id": op.id,
                    "action": op.action,
                    "column": col,
                    "status": "applied",
                    "detail": detail,
                    **({"lost_fraction": 1 - int(cleaned[col].count()) / before_count}
                       if before_count else {}),
                }
            )
        except Exception as exc:
            audit_log.append(
                {
                    "id": op.id,
                    "action": op.action,
                    "column": col,
                    "status": "error",
                    "detail": str(exc),
                }
            )

    return cleaned, audit_log
