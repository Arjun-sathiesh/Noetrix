import re
from typing import Any
import numpy as np
import pandas as pd

NULL_SENTINELS = {
    "",
    " ",
    "n/a",
    "na",
    "n.a.",
    "null",
    "none",
    "nan",
    "nil",
    "-",
    "--",
    "?",
    "unknown",
    "missing",
}

_NUMERIC_STRING_RE = re.compile(r"^[+-]?[\$€£₹]?\s*\d{1,3}(?:,\d{3})*(?:\.\d+)?\s*%?$")
_SIMPLE_NUMERIC_RE = re.compile(r"^[+-]?[\$€£₹]?\s*\d+(?:\.\d+)?\s*%?$")
_BOOLEAN_TOKENS = {"true", "false", "yes", "no", "y", "n", "t", "f"}


def _safe_float(value: Any) -> float | None:
    if value is None:
        return None
    try:
        result = float(value)
        if np.isnan(result) or np.isinf(result):
            return None
        return round(result, 4)
    except (TypeError, ValueError):
        return None


def _is_string_like(series: pd.Series) -> bool:
    return (
        pd.api.types.is_object_dtype(series)
        or pd.api.types.is_string_dtype(series)
    )


def _count_disguised_nulls(series: pd.Series) -> int:
    if not _is_string_like(series):
        return 0
    non_null = series.dropna().astype(str).str.strip().str.lower()
    return int(non_null.isin(NULL_SENTINELS).sum())


def _is_numeric_string(series: pd.Series) -> bool:
    if not _is_string_like(series):
        return False
    non_null = series.dropna().astype(str).str.strip()
    non_null = non_null[~non_null.str.lower().isin(NULL_SENTINELS)]
    if len(non_null) < 3:
        return False
    sample = non_null.head(50)
    matches = sample.apply(
        lambda s: bool(_NUMERIC_STRING_RE.match(s) or _SIMPLE_NUMERIC_RE.match(s))
    )
    return float(matches.mean()) >= 0.85


def _is_datetime_string(series: pd.Series) -> bool:
    if not _is_string_like(series):
        return False
    non_null = series.dropna().astype(str).str.strip()
    non_null = non_null[~non_null.str.lower().isin(NULL_SENTINELS)]
    if len(non_null) < 3:
        return False
    sample = non_null.head(30)
    # Exclude pure numeric / currency strings so numbers aren't parsed as timestamps
    if sample.apply(lambda s: bool(_SIMPLE_NUMERIC_RE.match(s))).mean() >= 0.5:
        return False
    parsed = pd.to_datetime(sample, errors="coerce", format="mixed")
    return float(parsed.notna().mean()) >= 0.85


def _has_whitespace_issues(series: pd.Series) -> bool:
    if not _is_string_like(series):
        return False
    sample = series.dropna().astype(str).head(200)
    if sample.empty:
        return False
    return bool((sample != sample.str.strip()).any() or sample.str.contains(r"\s{2,}", regex=True).any())


def _has_mixed_case_duplicates(series: pd.Series) -> bool:
    if not _is_string_like(series):
        return False
    non_null = series.dropna().astype(str).str.strip()
    non_null = non_null[~non_null.str.lower().isin(NULL_SENTINELS)]
    if non_null.empty:
        return False
    raw_unique = int(non_null.nunique())
    lower_unique = int(non_null.str.lower().nunique())
    return 0 < lower_unique < raw_unique and raw_unique <= 100


def _infer_role(series: pd.Series, n_rows: int) -> str:
    non_null_count = int(series.notna().sum())
    if non_null_count == 0:
        return "all_null"
    if pd.api.types.is_bool_dtype(series):
        return "boolean"
    if pd.api.types.is_datetime64_any_dtype(series):
        return "datetime"
    if pd.api.types.is_numeric_dtype(series):
        finite = series.replace([np.inf, -np.inf], np.nan).dropna()
        n_unique = int(finite.nunique())
        if n_unique == 2:
            return "boolean_numeric"
        if n_rows >= 5 and n_unique == n_rows and pd.api.types.is_integer_dtype(series):
            return "id_like"
        return "numeric"

    non_null = series.dropna().astype(str).str.strip()
    non_null = non_null[~non_null.str.lower().isin(NULL_SENTINELS)]
    if non_null.empty:
        return "all_null"

    lower_unique = set(non_null.str.lower().unique())
    if len(lower_unique) == 2 and lower_unique.issubset(_BOOLEAN_TOKENS):
        return "boolean_string"

    if _is_numeric_string(series):
        return "numeric_string"

    if _is_datetime_string(series):
        return "datetime_string"

    n_unique = int(non_null.nunique())
    if n_rows >= 20 and n_unique / max(len(non_null), 1) > 0.95 and n_unique > 20:
        return "text_or_id"

    return "categorical"


def _iqr_outlier_count(series: pd.Series) -> int:
    clean = series.replace([np.inf, -np.inf], np.nan).dropna()
    if len(clean) < 10:
        return 0
    q1 = clean.quantile(0.25)
    q3 = clean.quantile(0.75)
    iqr = q3 - q1
    if iqr == 0:
        return 0
    lower = q1 - 1.5 * iqr
    upper = q3 + 1.5 * iqr
    return int(((clean < lower) | (clean > upper)).sum())


def profile_dataframe(df: pd.DataFrame, sample_rows: int = 5) -> dict[str, Any]:
    """Deterministically profile a DataFrame with real-world messy-data diagnostics."""
    n_rows, n_cols = df.shape
    duplicate_rows = int(df.duplicated().sum())

    columns: list[dict[str, Any]] = []
    quality_flags: list[dict[str, Any]] = []
    candidate_targets: list[str] = []

    for col in df.columns:
        series = df[col]
        missing_count = int(series.isna().sum())
        missing_pct = round((missing_count / n_rows) * 100, 2) if n_rows else 0.0
        disguised_nulls = _count_disguised_nulls(series)
        n_unique = int(series.nunique(dropna=True))
        role = _infer_role(series, n_rows)

        col_info: dict[str, Any] = {
            "name": col,
            "dtype": str(series.dtype),
            "role": role,
            "missing_count": missing_count,
            "missing_pct": missing_pct,
            "disguised_nulls": disguised_nulls,
            "n_unique": n_unique,
            "is_constant": n_unique <= 1 and role != "all_null",
            "is_all_null": role == "all_null",
        }

        if pd.api.types.is_numeric_dtype(series) and role != "boolean":
            inf_count = int(np.isinf(series.to_numpy(dtype=float, na_value=np.nan)).sum())
            clean = series.replace([np.inf, -np.inf], np.nan).dropna()
            outliers = _iqr_outlier_count(series)
            col_info.update(
                {
                    "inf_count": inf_count,
                    "min": _safe_float(clean.min()) if len(clean) else None,
                    "max": _safe_float(clean.max()) if len(clean) else None,
                    "mean": _safe_float(clean.mean()) if len(clean) else None,
                    "median": _safe_float(clean.median()) if len(clean) else None,
                    "std": _safe_float(clean.std()) if len(clean) >= 2 else None,
                    "skewness": _safe_float(clean.skew()) if len(clean) >= 3 else None,
                    "iqr_outliers": outliers,
                }
            )
            if inf_count > 0:
                quality_flags.append(
                    {
                        "column": col,
                        "issue": "infinite_values",
                        "detail": f"{inf_count} infinite values detected",
                    }
                )
            if outliers > 0 and role == "numeric":
                quality_flags.append(
                    {
                        "column": col,
                        "issue": "outliers",
                        "detail": f"{outliers} IQR outliers detected",
                    }
                )
        else:
            top_vals = series.dropna().astype(str).value_counts().head(5).to_dict()
            col_info["top_values"] = top_vals

            ws_issue = _has_whitespace_issues(series)
            case_issue = _has_mixed_case_duplicates(series)
            col_info["has_whitespace_issues"] = ws_issue
            col_info["has_mixed_case_duplicates"] = case_issue

            if ws_issue:
                quality_flags.append(
                    {
                        "column": col,
                        "issue": "whitespace",
                        "detail": "Leading, trailing, or repeated internal whitespace detected",
                    }
                )
            if case_issue and role == "categorical":
                quality_flags.append(
                    {
                        "column": col,
                        "issue": "mixed_case_duplicates",
                        "detail": "Same category appears with inconsistent casing",
                    }
                )

        if disguised_nulls > 0:
            quality_flags.append(
                {
                    "column": col,
                    "issue": "disguised_nulls",
                    "detail": f"{disguised_nulls} placeholder null strings (e.g., N/A, -, ?)",
                }
            )
        if missing_count > 0:
            quality_flags.append(
                {
                    "column": col,
                    "issue": "missing_values",
                    "detail": f"{missing_count} missing ({missing_pct}%)",
                }
            )
        if role == "all_null":
            quality_flags.append(
                {
                    "column": col,
                    "issue": "all_null_column",
                    "detail": "Column is entirely empty or contains only null placeholders",
                }
            )
        elif col_info["is_constant"]:
            quality_flags.append(
                {
                    "column": col,
                    "issue": "constant_column",
                    "detail": "Column has <= 1 unique non-null value",
                }
            )
        if role == "numeric_string":
            quality_flags.append(
                {
                    "column": col,
                    "issue": "numeric_as_string",
                    "detail": "Formatted numeric/currency/percent values stored as text",
                }
            )
        if role == "datetime_string":
            quality_flags.append(
                {
                    "column": col,
                    "issue": "datetime_as_string",
                    "detail": "Stored as string but parses like datetime",
                }
            )
        if role == "id_like":
            quality_flags.append(
                {
                    "column": col,
                    "issue": "id_like_column",
                    "detail": "All integer values are unique (likely identifier)",
                }
            )

        is_id_name = col.lower() == "id" or col.lower().endswith("_id")
        if (
            role in {"boolean", "boolean_numeric", "boolean_string"}
            or (role in {"numeric", "categorical"} and 2 <= n_unique <= max(20, int(n_rows * 0.2)))
        ) and not is_id_name:
            candidate_targets.append(col)

        columns.append(col_info)

    if duplicate_rows > 0:
        quality_flags.append(
            {
                "column": None,
                "issue": "duplicate_rows",
                "detail": f"{duplicate_rows} exact duplicate rows detected",
            }
        )

    preview_df = df.head(sample_rows).copy()
    preview: list[dict[str, Any]] = []
    for record in preview_df.to_dict(orient="records"):
        clean_rec: dict[str, Any] = {}
        for k, v in record.items():
            if v is None or pd.isna(v):
                clean_rec[k] = None
            elif isinstance(v, (float, np.floating)) and (np.isnan(v) or np.isinf(v)):
                clean_rec[k] = None
            elif isinstance(v, (np.integer,)):
                clean_rec[k] = int(v)
            elif isinstance(v, (np.floating,)):
                clean_rec[k] = float(v)
            elif isinstance(v, (pd.Timestamp,)):
                clean_rec[k] = v.isoformat()
            else:
                clean_rec[k] = v
        preview.append(clean_rec)

    return {
        "row_count": n_rows,
        "column_count": n_cols,
        "duplicate_rows": duplicate_rows,
        "memory_mb": round(float(df.memory_usage(deep=True).sum()) / (1024 * 1024), 4),
        "columns": columns,
        "quality_flags": quality_flags,
        "candidate_targets": candidate_targets[:8],
        "sample_rows": preview,
    }


def compact_schema_summary(profile: dict[str, Any]) -> dict[str, Any]:
    """Produce a token-friendly summary suitable for LLM prompts."""
    return {
        "row_count": profile["row_count"],
        "column_count": profile["column_count"],
        "duplicate_rows": profile["duplicate_rows"],
        "columns": [
            {
                "name": c["name"],
                "role": c["role"],
                "dtype": c["dtype"],
                "missing_pct": c["missing_pct"],
                "disguised_nulls": c["disguised_nulls"],
                "n_unique": c["n_unique"],
                "is_constant": c["is_constant"],
                "is_all_null": c["is_all_null"],
                "inf_count": c.get("inf_count", 0),
                "skewness": c.get("skewness"),
                "iqr_outliers": c.get("iqr_outliers", 0),
                "has_whitespace_issues": c.get("has_whitespace_issues", False),
                "has_mixed_case_duplicates": c.get("has_mixed_case_duplicates", False),
            }
            for c in profile["columns"]
        ],
        "quality_flags": profile["quality_flags"],
        "candidate_targets": profile["candidate_targets"],
    }
