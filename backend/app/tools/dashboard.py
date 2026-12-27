"""Power BI–style interactive dashboard metadata, filtering & KPI helpers."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from app.tools.eda import compute_eda
from app.tools.stats_tests import run_statistical_tests
from app.tools.visualization import build_charts


def _safe_num(val: Any, decimals: int = 2) -> float | None:
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return round(f, decimals)


def get_dashboard_meta(df: pd.DataFrame) -> dict[str, Any]:
    """Return slicer-ready categorical columns, numeric columns, and dataset counts."""
    numeric_cols: list[str] = []
    categorical_slicers: list[dict[str, Any]] = []

    for col in df.columns:
        s = df[col]
        if pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s):
            if s.dropna().nunique() >= 2:
                numeric_cols.append(col)
        elif not pd.api.types.is_datetime64_any_dtype(s):
            clean = s.dropna().astype(str).str.strip()
            clean = clean[clean != ""]
            n_uniq = int(clean.nunique())
            if 2 <= n_uniq <= 25:
                vc = clean.value_counts().head(20)
                categorical_slicers.append(
                    {
                        "column": col,
                        "n_unique": n_uniq,
                        "options": [
                            {"value": str(k), "count": int(v)}
                            for k, v in vc.items()
                        ],
                    }
                )

    return {
        "total_rows": int(len(df)),
        "total_columns": int(len(df.columns)),
        "numeric_columns": numeric_cols,
        "all_columns": [str(c) for c in df.columns],
        "slicers": categorical_slicers[:10],
    }


def apply_filters(df: pd.DataFrame, filters: dict[str, list[str]]) -> pd.DataFrame:
    """Apply multi-select categorical slicers safely."""
    filtered = df
    for col, values in filters.items():
        if not values or col not in filtered.columns:
            continue
        str_vals = {str(v) for v in values}
        mask = filtered[col].astype(str).str.strip().isin(str_vals)
        filtered = filtered[mask]
    return filtered


def compute_dashboard_snapshot(
    df: pd.DataFrame,
    filters: dict[str, list[str]] | None = None,
    max_charts: int = 20,
) -> dict[str, Any]:
    """Compute filtered KPIs, EDA stats, and dynamic charts for the BI dashboard."""
    total_rows = int(len(df))
    filtered = apply_filters(df, filters or {})
    filtered_rows = int(len(filtered))

    numeric_kpis: list[dict[str, Any]] = []
    num_cols = [
        c
        for c in filtered.columns
        if pd.api.types.is_numeric_dtype(filtered[c]) and not pd.api.types.is_bool_dtype(filtered[c])
    ]
    for col in num_cols[:4]:
        s = pd.to_numeric(filtered[col], errors="coerce").replace([np.inf, -np.inf], np.nan).dropna()
        if s.empty:
            continue
        numeric_kpis.append(
            {
                "column": col,
                "mean": _safe_num(s.mean(), 2),
                "median": _safe_num(s.median(), 2),
                "total": _safe_num(s.sum(), 2),
            }
        )

    if filtered_rows < 2:
        return {
            "total_rows": total_rows,
            "filtered_rows": filtered_rows,
            "pct_of_total": round((filtered_rows / total_rows) * 100, 1) if total_rows else 0.0,
            "numeric_kpis": numeric_kpis,
            "significant_tests": 0,
            "strong_correlations": 0,
            "charts": [],
        }

    # For very large filtered datasets (e.g. 100k+ rows), sample down for responsive BI rendering
    work_df = (
        filtered.sample(n=25000, random_state=42)
        if filtered_rows > 25000
        else filtered
    )
    eda = compute_eda(work_df)
    stats_tests = run_statistical_tests(work_df)
    charts = build_charts(work_df, eda, stats_tests, max_charts=max_charts)

    return {
        "total_rows": total_rows,
        "filtered_rows": filtered_rows,
        "pct_of_total": round((filtered_rows / total_rows) * 100, 1) if total_rows else 0.0,
        "sampled_for_speed": filtered_rows > 25000,
        "numeric_kpis": numeric_kpis,
        "significant_tests": stats_tests["summary"]["significant_group_or_assoc_findings"],
        "strong_correlations": len(eda["correlations"]["strong_pairs"]),
        "charts": charts,
    }
