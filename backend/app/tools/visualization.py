"""Deterministic Plotly Chart Builder (Step 6) with warm editorial studio theme."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
import plotly.graph_objects as go

STUDIO_PALETTE = [
    "#0F5132",  # emerald
    "#0F766E",  # teal
    "#1D4ED8",  # cobalt
    "#D95D39",  # terracotta
    "#C27803",  # amber
    "#7C3AED",  # plum
]


def _sanitize_for_json(obj: Any) -> Any:
    """Recursively replace NaN/Inf and numpy scalars so strict JSON serialization always passes."""
    if isinstance(obj, dict):
        return {str(k): _sanitize_for_json(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_sanitize_for_json(v) for v in obj]
    if isinstance(obj, tuple):
        return [_sanitize_for_json(v) for v in obj]
    if isinstance(obj, np.integer):
        return int(obj)
    if isinstance(obj, np.floating):
        val = float(obj)
        return None if (math.isnan(val) or math.isinf(val)) else val
    if isinstance(obj, np.ndarray):
        return _sanitize_for_json(obj.tolist())
    if isinstance(obj, float):
        return None if (math.isnan(obj) or math.isinf(obj)) else obj
    if isinstance(obj, np.bool_):
        return bool(obj)
    return obj


def _apply_editorial_layout(fig: go.Figure, title: str, x_title: str = "", y_title: str = "") -> go.Figure:
    fig.update_layout(
        title=dict(
            text=title,
            font=dict(family="Inter, system-ui, sans-serif", size=15, color="#18181B"),
            x=0.02,
            xanchor="left",
        ),
        paper_bgcolor="#FFFFFF",
        plot_bgcolor="#FAF9F7",
        font=dict(family="Inter, system-ui, sans-serif", size=12, color="#52525B"),
        margin=dict(l=48, r=24, t=54, b=46),
        xaxis=dict(
            title=x_title,
            gridcolor="#ECEAE2",
            zerolinecolor="#D8D5CC",
            linecolor="#E4E2DA",
        ),
        yaxis=dict(
            title=y_title,
            gridcolor="#ECEAE2",
            zerolinecolor="#D8D5CC",
            linecolor="#E4E2DA",
        ),
        hoverlabel=dict(bgcolor="#18181B", font=dict(color="#FFFFFF", size=11)),
    )
    return fig


def build_charts(
    df: pd.DataFrame,
    eda: dict[str, Any],
    stats_tests: dict[str, Any],
) -> list[dict[str, Any]]:
    """Build up to 6 informative, non-redundant interactive Plotly chart specs."""
    charts: list[dict[str, Any]] = []
    num_cols = eda.get("numeric_columns", [])
    cat_summary = eda.get("categorical_summary", [])

    # 1. Distribution histograms (up to 2 informative numeric columns)
    for idx, col in enumerate(num_cols[:2]):
        s = pd.to_numeric(df[col], errors="coerce").replace([np.inf, -np.inf], np.nan).dropna()
        if len(s) < 3:
            continue
        color = STUDIO_PALETTE[idx % len(STUDIO_PALETTE)]
        fig = go.Figure(
            data=[
                go.Histogram(
                    x=s.tolist(),
                    marker=dict(color=color, opacity=0.84, line=dict(color="#FFFFFF", width=1)),
                    nbinsx=min(28, max(8, int(math.sqrt(len(s))))),
                    name=col,
                )
            ]
        )
        title = f"Distribution of {col}"
        _apply_editorial_layout(fig, title, x_title=col, y_title="Count")
        charts.append(
            {
                "id": f"dist_{idx + 1}",
                "title": title,
                "chart_type": "histogram",
                "caption": (
                    f"Shows value spread across {len(s):,} non-null rows "
                    f"(median: {round(float(s.median()), 2)})."
                ),
                "figure": _sanitize_for_json(fig.to_dict()),
            }
        )

    # 2. Correlation heatmap (when >= 2 numeric columns)
    corr_cols = eda.get("correlations", {}).get("columns", [])
    pearson = eda.get("correlations", {}).get("pearson", {})
    if len(corr_cols) >= 2 and pearson:
        z = [[pearson.get(r, {}).get(c, 0.0) or 0.0 for c in corr_cols] for r in corr_cols]
        fig = go.Figure(
            data=[
                go.Heatmap(
                    z=z,
                    x=corr_cols,
                    y=corr_cols,
                    zmin=-1,
                    zmax=1,
                    colorscale=[
                        [0.0, "#D95D39"],
                        [0.5, "#FAF9F7"],
                        [1.0, "#0F5132"],
                    ],
                    text=[[f"{val:.2f}" for val in row] for row in z],
                    texttemplate="%{text}",
                    textfont=dict(size=10),
                    hovertemplate="%{y} vs %{x}: r = %{z:.3f}<extra></extra>",
                )
            ]
        )
        title = "Numeric Correlation Matrix (Pearson)"
        _apply_editorial_layout(fig, title)
        fig.update_layout(margin=dict(l=90, r=24, t=54, b=80))
        charts.append(
            {
                "id": "corr_heatmap",
                "title": title,
                "chart_type": "heatmap",
                "caption": f"Pairwise linear relationships across {len(corr_cols)} numeric features.",
                "figure": _sanitize_for_json(fig.to_dict()),
            }
        )

    # 3. Scatter plot for strongest numeric pair
    strong_pairs = eda.get("correlations", {}).get("strong_pairs", [])
    if strong_pairs:
        top_pair = strong_pairs[0]
        ca, cb = top_pair["col_a"], top_pair["col_b"]
        sub = df[[ca, cb]].apply(pd.to_numeric, errors="coerce").replace(
            [np.inf, -np.inf], np.nan
        ).dropna()
        if len(sub) > 600:
            sub = sub.sample(n=600, random_state=42)
        if len(sub) >= 3:
            fig = go.Figure(
                data=[
                    go.Scatter(
                        x=sub[ca].tolist(),
                        y=sub[cb].tolist(),
                        mode="markers",
                        marker=dict(
                            color="#1D4ED8",
                            size=7,
                            opacity=0.68,
                            line=dict(color="#FFFFFF", width=0.8),
                        ),
                        name=f"{ca} vs {cb}",
                    )
                ]
            )
            title = f"{ca} vs {cb} (r = {top_pair['pearson_r']})"
            _apply_editorial_layout(fig, title, x_title=ca, y_title=cb)
            charts.append(
                {
                    "id": "scatter_top_pair",
                    "title": title,
                    "chart_type": "scatter",
                    "caption": (
                        f"{top_pair['strength'].capitalize()} {top_pair['direction']} "
                        f"correlation detected between {ca} and {cb}."
                    ),
                    "figure": _sanitize_for_json(fig.to_dict()),
                }
            )

    # 4. Top-N categorical bar charts (up to 2 informative categorical columns)
    bar_candidates = [
        item for item in cat_summary if 2 <= item["n_unique"] <= 50 and item["top_values"]
    ][:2]
    for idx, item in enumerate(bar_candidates):
        col = item["column"]
        labels = list(item["top_values"].keys())
        values = list(item["top_values"].values())
        if item.get("other_count", 0) > 0:
            labels.append("Other")
            values.append(item["other_count"])
        color = STUDIO_PALETTE[(idx + 3) % len(STUDIO_PALETTE)]
        fig = go.Figure(
            data=[
                go.Bar(
                    x=labels,
                    y=values,
                    marker=dict(color=color, opacity=0.86),
                    name=col,
                )
            ]
        )
        title = f"Top Categories in {col}"
        _apply_editorial_layout(fig, title, x_title=col, y_title="Frequency")
        charts.append(
            {
                "id": f"cat_bar_{idx + 1}",
                "title": title,
                "chart_type": "bar",
                "caption": (
                    f"Dominant value '{item['dominant_value']}' accounts for "
                    f"{item['dominant_pct']}% of non-null rows."
                ),
                "figure": _sanitize_for_json(fig.to_dict()),
            }
        )

    # 5. Grouped box plot for the strongest significant t-test or ANOVA result
    sig_group_test = next(
        (
            r
            for r in (
                *stats_tests.get("ttest_results", []),
                *stats_tests.get("anova_results", []),
            )
            if r.get("significant")
        ),
        None,
    )
    if sig_group_test:
        cat_col = sig_group_test["categorical"]
        num_col = sig_group_test["numeric"]
        sub = pd.DataFrame(
            {
                "g": df[cat_col].astype(str).str.strip(),
                "y": pd.to_numeric(df[num_col], errors="coerce").replace([np.inf, -np.inf], np.nan),
            }
        ).dropna()
        top_groups = sub["g"].value_counts().index[:6].tolist()
        if len(top_groups) >= 2:
            fig = go.Figure()
            for idx, grp in enumerate(top_groups):
                vals = sub.loc[sub["g"] == grp, "y"].tolist()
                fig.add_trace(
                    go.Box(
                        y=vals,
                        name=str(grp),
                        marker_color=STUDIO_PALETTE[idx % len(STUDIO_PALETTE)],
                        boxmean=True,
                    )
                )
            title = f"{num_col} by {cat_col} (p = {sig_group_test['p_value']})"
            _apply_editorial_layout(fig, title, x_title=cat_col, y_title=num_col)
            charts.append(
                {
                    "id": "sig_group_box",
                    "title": title,
                    "chart_type": "box",
                    "caption": (
                        f"{sig_group_test['test']} indicates a significant difference "
                        f"(effect: {sig_group_test['effect_size']} {sig_group_test['effect_metric']})."
                    ),
                    "figure": _sanitize_for_json(fig.to_dict()),
                }
            )

    return charts[:6]
