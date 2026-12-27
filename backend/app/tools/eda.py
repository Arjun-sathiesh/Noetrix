"""Deterministic Exploratory Data Analysis (Step 4) hardened for real-world data."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd


def _safe_float(value: Any, decimals: int = 4) -> float | None:
    if value is None:
        return None
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return round(f, decimals)


def _get_column_groups(df: pd.DataFrame) -> tuple[list[str], list[str], list[str]]:
    numeric_cols: list[str] = []
    datetime_cols: list[str] = []
    categorical_cols: list[str] = []

    for col in df.columns:
        s = df[col]
        if pd.api.types.is_bool_dtype(s):
            categorical_cols.append(col)
        elif pd.api.types.is_numeric_dtype(s):
            numeric_cols.append(col)
        elif pd.api.types.is_datetime64_any_dtype(s):
            datetime_cols.append(col)
        else:
            categorical_cols.append(col)

    return numeric_cols, categorical_cols, datetime_cols


def compute_eda(df: pd.DataFrame) -> dict[str, Any]:
    """Compute univariate summaries, correlations, crosstabs, and datetime spans."""
    n_rows = int(len(df))
    numeric_cols, categorical_cols, datetime_cols = _get_column_groups(df)

    # 1. Numeric summaries
    numeric_summary: list[dict[str, Any]] = []
    for col in numeric_cols:
        s = pd.to_numeric(df[col], errors="coerce").replace([np.inf, -np.inf], np.nan).dropna()
        if s.empty:
            continue
        q25 = float(s.quantile(0.25))
        q50 = float(s.quantile(0.50))
        q75 = float(s.quantile(0.75))
        numeric_summary.append(
            {
                "column": col,
                "count": int(s.shape[0]),
                "mean": _safe_float(s.mean()),
                "std": _safe_float(s.std(ddof=1)) if len(s) > 1 else 0.0,
                "min": _safe_float(s.min()),
                "q25": _safe_float(q25),
                "median": _safe_float(q50),
                "q75": _safe_float(q75),
                "max": _safe_float(s.max()),
                "iqr": _safe_float(q75 - q25),
                "skewness": _safe_float(s.skew()) if len(s) >= 3 else 0.0,
                "kurtosis": _safe_float(s.kurt()) if len(s) >= 4 else 0.0,
                "zeros": int((s == 0).sum()),
                "negatives": int((s < 0).sum()),
            }
        )

    # 2. Categorical summaries (Top-10 + __other__ bucket)
    categorical_summary: list[dict[str, Any]] = []
    for col in categorical_cols:
        s = df[col].dropna().astype(str).str.strip()
        s = s[s != ""]
        if s.empty:
            continue
        vc = s.value_counts()
        top_items = vc.head(10)
        top_values = {str(k): int(v) for k, v in top_items.items()}
        other_count = int(vc.iloc[10:].sum()) if len(vc) > 10 else 0
        dominant_count = int(vc.iloc[0])
        categorical_summary.append(
            {
                "column": col,
                "count": int(s.shape[0]),
                "n_unique": int(vc.shape[0]),
                "dominant_value": str(vc.index[0]),
                "dominant_pct": _safe_float((dominant_count / len(s)) * 100, 2),
                "top_values": top_values,
                "other_count": other_count,
            }
        )

    # 3. Correlation matrices (Pearson + Spearman) on non-constant numeric columns
    valid_num_cols: list[str] = []
    for col in numeric_cols:
        s = pd.to_numeric(df[col], errors="coerce").replace([np.inf, -np.inf], np.nan)
        if s.dropna().nunique() >= 2:
            valid_num_cols.append(col)

    # Cap matrix width to 15 highest-variance columns for readability
    if len(valid_num_cols) > 15:
        variances = {
            c: float(pd.to_numeric(df[c], errors="coerce").var(skipna=True) or 0.0)
            for c in valid_num_cols
        }
        valid_num_cols = sorted(valid_num_cols, key=lambda c: variances[c], reverse=True)[:15]

    pearson_matrix: dict[str, dict[str, float | None]] = {}
    spearman_matrix: dict[str, dict[str, float | None]] = {}
    strong_pairs: list[dict[str, Any]] = []

    if len(valid_num_cols) >= 2 and n_rows >= 3:
        num_df = df[valid_num_cols].apply(pd.to_numeric, errors="coerce").replace(
            [np.inf, -np.inf], np.nan
        )
        p_corr = num_df.corr(method="pearson")
        s_corr = num_df.corr(method="spearman")

        for c1 in valid_num_cols:
            pearson_matrix[c1] = {c2: _safe_float(p_corr.loc[c1, c2], 3) for c2 in valid_num_cols}
            spearman_matrix[c1] = {c2: _safe_float(s_corr.loc[c1, c2], 3) for c2 in valid_num_cols}

        for i in range(len(valid_num_cols)):
            for j in range(i + 1, len(valid_num_cols)):
                c1, c2 = valid_num_cols[i], valid_num_cols[j]
                pr = _safe_float(p_corr.loc[c1, c2], 3)
                sr = _safe_float(s_corr.loc[c1, c2], 3)
                if pr is not None and abs(pr) >= 0.35:
                    strength = (
                        "very strong"
                        if abs(pr) >= 0.8
                        else "strong"
                        if abs(pr) >= 0.6
                        else "moderate"
                    )
                    direction = "positive" if pr > 0 else "negative"
                    strong_pairs.append(
                        {
                            "col_a": c1,
                            "col_b": c2,
                            "pearson_r": pr,
                            "spearman_r": sr,
                            "strength": strength,
                            "direction": direction,
                        }
                    )
        strong_pairs.sort(key=lambda x: abs(x["pearson_r"] or 0.0), reverse=True)
        strong_pairs = strong_pairs[:12]

    # 4. Crosstabs for low-cardinality categorical pairs
    low_card_cats = [
        item["column"]
        for item in categorical_summary
        if 2 <= item["n_unique"] <= 8
    ][:5]
    crosstabs: list[dict[str, Any]] = []
    for i in range(len(low_card_cats)):
        for j in range(i + 1, len(low_card_cats)):
            if len(crosstabs) >= 3:
                break
            c1, c2 = low_card_cats[i], low_card_cats[j]
            ct = pd.crosstab(df[c1].fillna("Missing").astype(str), df[c2].fillna("Missing").astype(str))
            crosstabs.append(
                {
                    "row_col": c1,
                    "col_col": c2,
                    "index": [str(x) for x in ct.index.tolist()],
                    "columns": [str(x) for x in ct.columns.tolist()],
                    "values": [[int(v) for v in row] for row in ct.values.tolist()],
                }
            )

    # 5. Datetime summary
    datetime_summary: list[dict[str, Any]] = []
    for col in datetime_cols:
        s = pd.to_datetime(df[col], errors="coerce").dropna()
        if s.empty:
            continue
        span_days = int((s.max() - s.min()).days)
        datetime_summary.append(
            {
                "column": col,
                "count": int(s.shape[0]),
                "min": s.min().isoformat(),
                "max": s.max().isoformat(),
                "span_days": span_days,
            }
        )

    return {
        "row_count": n_rows,
        "column_count": int(len(df.columns)),
        "numeric_columns": valid_num_cols,
        "categorical_columns": [c["column"] for c in categorical_summary],
        "datetime_columns": datetime_cols,
        "numeric_summary": numeric_summary,
        "categorical_summary": categorical_summary,
        "correlations": {
            "columns": valid_num_cols,
            "pearson": pearson_matrix,
            "spearman": spearman_matrix,
            "strong_pairs": strong_pairs,
        },
        "crosstabs": crosstabs,
        "datetime_summary": datetime_summary,
    }
