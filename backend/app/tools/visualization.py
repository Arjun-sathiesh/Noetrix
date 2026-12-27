"""Deterministic Plotly Chart Builder (Step 6) with dynamic dataset-aware coverage."""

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
    "#BE185D",  # berry
    "#0369A1",  # cerulean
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
        return None if (math.isnan(obj) or math.isinf(val := obj)) else val
    if isinstance(obj, np.bool_):
        return bool(obj)
    return obj


def _apply_editorial_layout(
    fig: go.Figure, title: str, x_title: str = "", y_title: str = ""
) -> go.Figure:
    fig.update_layout(
        title=dict(
            text=title,
            font=dict(family="Inter, system-ui, sans-serif", size=14, color="#18181B"),
            x=0.02,
            xanchor="left",
        ),
        paper_bgcolor="#FFFFFF",
        plot_bgcolor="#FAF9F7",
        font=dict(family="Inter, system-ui, sans-serif", size=11, color="#52525B"),
        margin=dict(l=48, r=20, t=50, b=46),
        xaxis=dict(
            title=x_title,
            gridcolor="#ECEAE2",
            zerolinecolor="#D8D5CC",
            linecolor="#E4E2DA",
            automargin=True,
        ),
        yaxis=dict(
            title=y_title,
            gridcolor="#ECEAE2",
            zerolinecolor="#D8D5CC",
            linecolor="#E4E2DA",
            automargin=True,
        ),
        hoverlabel=dict(bgcolor="#18181B", font=dict(color="#FFFFFF", size=11)),
    )
    return fig


def build_charts(
    df: pd.DataFrame,
    eda: dict[str, Any],
    stats_tests: dict[str, Any],
    max_charts: int = 20,
) -> list[dict[str, Any]]:
    """
    Build a rich, non-redundant suite of interactive Plotly charts that scales
    naturally with dataset width (up to max_charts, default 20).
    """
    charts: list[dict[str, Any]] = []
    num_cols = eda.get("numeric_columns", [])
    cat_summary = eda.get("categorical_summary", [])

    # 1. Distribution histograms (up to 6 numeric columns)
    for idx, col in enumerate(num_cols[:6]):
        s = pd.to_numeric(df[col], errors="coerce").replace([np.inf, -np.inf], np.nan).dropna()
        if len(s) < 3:
            continue
        color = STUDIO_PALETTE[idx % len(STUDIO_PALETTE)]
        fig = go.Figure(
            data=[
                go.Histogram(
                    x=s.tolist(),
                    marker=dict(color=color, opacity=0.84, line=dict(color="#FFFFFF", width=0.8)),
                    nbinsx=min(30, max(8, int(math.sqrt(len(s))))),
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
                "category": "distribution",
                "caption": (
                    f"Value spread across {len(s):,} non-null rows "
                    f"(median: {round(float(s.median()), 2)}, mean: {round(float(s.mean()), 2)})."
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
                    textfont=dict(size=9),
                    hovertemplate="%{y} vs %{x}: r = %{z:.3f}<extra></extra>",
                )
            ]
        )
        title = "Numeric Correlation Matrix (Pearson)"
        _apply_editorial_layout(fig, title)
        fig.update_layout(margin=dict(l=90, r=20, t=50, b=80))
        charts.append(
            {
                "id": "corr_heatmap",
                "title": title,
                "chart_type": "heatmap",
                "category": "correlation",
                "caption": f"Pairwise linear relationships across {len(corr_cols)} numeric features.",
                "figure": _sanitize_for_json(fig.to_dict()),
            }
        )

    # 3. Scatter plots for top 3 strong numeric pairs
    strong_pairs = eda.get("correlations", {}).get("strong_pairs", [])
    for idx, pair in enumerate(strong_pairs[:3]):
        ca, cb = pair["col_a"], pair["col_b"]
        sub = (
            df[[ca, cb]]
            .apply(pd.to_numeric, errors="coerce")
            .replace([np.inf, -np.inf], np.nan)
            .dropna()
        )
        if len(sub) > 650:
            sub = sub.sample(n=650, random_state=42)
        if len(sub) < 3:
            continue
        color = STUDIO_PALETTE[(idx + 2) % len(STUDIO_PALETTE)]
        fig = go.Figure(
            data=[
                go.Scatter(
                    x=sub[ca].tolist(),
                    y=sub[cb].tolist(),
                    mode="markers",
                    marker=dict(
                        color=color,
                        size=6.5,
                        opacity=0.62,
                        line=dict(color="#FFFFFF", width=0.6),
                    ),
                    name=f"{ca} vs {cb}",
                )
            ]
        )
        title = f"{ca} vs {cb} (r = {pair['pearson_r']})"
        _apply_editorial_layout(fig, title, x_title=ca, y_title=cb)
        charts.append(
            {
                "id": f"scatter_{idx + 1}",
                "title": title,
                "chart_type": "scatter",
                "category": "relationship",
                "caption": (
                    f"{pair['strength'].capitalize()} {pair['direction']} "
                    f"correlation between {ca} and {cb}."
                ),
                "figure": _sanitize_for_json(fig.to_dict()),
            }
        )

    # 4. Top-N categorical bar charts (up to 6 informative categorical columns)
    bar_candidates = [
        item for item in cat_summary if 2 <= item["n_unique"] <= 80 and item["top_values"]
    ][:6]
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
                "category": "categorical",
                "caption": (
                    f"Dominant value '{item['dominant_value']}' accounts for "
                    f"{item['dominant_pct']}% of non-null rows ({item['n_unique']} unique)."
                ),
                "figure": _sanitize_for_json(fig.to_dict()),
            }
        )

    # 5. Grouped box plots for top 3 significant t-test / ANOVA findings
    sig_group_tests = [
        r
        for r in (
            *stats_tests.get("ttest_results", []),
            *stats_tests.get("anova_results", []),
        )
        if r.get("significant")
    ][:3]
    for t_idx, sig_test in enumerate(sig_group_tests):
        cat_col = sig_test["categorical"]
        num_col = sig_test["numeric"]
        sub = pd.DataFrame(
            {
                "g": df[cat_col].astype(str).str.strip(),
                "y": pd.to_numeric(df[num_col], errors="coerce").replace([np.inf, -np.inf], np.nan),
            }
        ).dropna()
        top_groups = sub["g"].value_counts().index[:6].tolist()
        if len(top_groups) < 2:
            continue
        fig = go.Figure()
        for idx, grp in enumerate(top_groups):
            vals = sub.loc[sub["g"] == grp, "y"]
            if len(vals) > 500:
                vals = vals.sample(n=500, random_state=42)
            fig.add_trace(
                go.Box(
                    y=vals.tolist(),
                    name=str(grp),
                    marker_color=STUDIO_PALETTE[idx % len(STUDIO_PALETTE)],
                    boxmean=True,
                )
            )
        title = f"{num_col} by {cat_col} (p = {sig_test['p_value']})"
        _apply_editorial_layout(fig, title, x_title=cat_col, y_title=num_col)
        charts.append(
            {
                "id": f"sig_group_box_{t_idx + 1}",
                "title": title,
                "chart_type": "box",
                "category": "group_comparison",
                "caption": (
                    f"{sig_test['test']} indicates a significant difference "
                    f"(effect: {sig_test['effect_size']} {sig_test['effect_metric']})."
                ),
                "figure": _sanitize_for_json(fig.to_dict()),
            }
        )

    # 6. Stacked bar charts for top 2 significant Chi-square associations
    sig_chi2 = [r for r in stats_tests.get("chi2_results", []) if r.get("significant")][:2]
    for c_idx, chi in enumerate(sig_chi2):
        c1, c2 = chi["col_a"], chi["col_b"]
        sub = df[[c1, c2]].dropna()
        if len(sub) < 5:
            continue
        top_a = sub[c1].astype(str).value_counts().index[:6]
        top_b = sub[c2].astype(str).value_counts().index[:6]
        filtered = sub[
            sub[c1].astype(str).isin(top_a) & sub[c2].astype(str).isin(top_b)
        ]
        ct = pd.crosstab(filtered[c1].astype(str), filtered[c2].astype(str))
        if ct.shape[0] < 2 or ct.shape[1] < 2:
            continue
        fig = go.Figure()
        for idx, col_val in enumerate(ct.columns):
            fig.add_trace(
                go.Bar(
                    name=str(col_val),
                    x=[str(x) for x in ct.index.tolist()],
                    y=[int(v) for v in ct[col_val].tolist()],
                    marker_color=STUDIO_PALETTE[idx % len(STUDIO_PALETTE)],
                )
            )
        fig.update_layout(barmode="stack")
        title = f"{c1} × {c2} (Cramér's V = {chi['effect_size']})"
        _apply_editorial_layout(fig, title, x_title=c1, y_title="Count")
        charts.append(
            {
                "id": f"assoc_stack_{c_idx + 1}",
                "title": title,
                "chart_type": "stacked_bar",
                "category": "association",
                "caption": (
                    f"Chi-square test found significant association "
                    f"(p = {chi['p_value']}, {chi['effect_label']} effect)."
                ),
                "figure": _sanitize_for_json(fig.to_dict()),
            }
        )

    return charts[:max_charts]


def build_custom_chart(
    df: pd.DataFrame,
    chart_type: str,
    x_col: str,
    y_col: str | None = None,
    group_col: str | None = None,
) -> dict[str, Any]:
    """Build an on-the-fly Power BI–style custom chart from user-selected columns."""
    if x_col not in df.columns:
        raise ValueError(f"Column {x_col!r} not found.")
    if y_col and y_col not in df.columns:
        raise ValueError(f"Column {y_col!r} not found.")
    if group_col and group_col not in df.columns:
        raise ValueError(f"Column {group_col!r} not found.")

    chart_type = chart_type.lower()

    if chart_type == "histogram":
        s = pd.to_numeric(df[x_col], errors="coerce").replace([np.inf, -np.inf], np.nan).dropna()
        if s.empty:
            vc = df[x_col].dropna().astype(str).value_counts().head(15)
            fig = go.Figure(
                data=[go.Bar(x=vc.index.tolist(), y=vc.values.tolist(), marker_color="#0F5132")]
            )
            title = f"Counts of {x_col}"
            _apply_editorial_layout(fig, title, x_title=x_col, y_title="Count")
        else:
            fig = go.Figure(
                data=[
                    go.Histogram(
                        x=s.tolist(),
                        marker=dict(color="#0F5132", opacity=0.86),
                        nbinsx=min(30, max(8, int(math.sqrt(len(s))))),
                    )
                ]
            )
            title = f"Histogram of {x_col}"
            _apply_editorial_layout(fig, title, x_title=x_col, y_title="Count")
    elif chart_type == "pie":
        vc = df[x_col].dropna().astype(str).value_counts().head(10)
        fig = go.Figure(
            data=[
                go.Pie(
                    labels=vc.index.tolist(),
                    values=vc.values.tolist(),
                    hole=0.42,
                    marker=dict(colors=STUDIO_PALETTE),
                )
            ]
        )
        title = f"Share by {x_col}"
        _apply_editorial_layout(fig, title)
    elif chart_type == "scatter":
        if not y_col:
            raise ValueError("Scatter plot requires both X and Y columns.")
        cols = [x_col, y_col] + ([group_col] if group_col else [])
        sub = df[cols].dropna()
        sub[x_col] = pd.to_numeric(sub[x_col], errors="coerce")
        sub[y_col] = pd.to_numeric(sub[y_col], errors="coerce")
        sub = sub.replace([np.inf, -np.inf], np.nan).dropna()
        if len(sub) > 1000:
            sub = sub.sample(n=1000, random_state=42)
        fig = go.Figure()
        if group_col:
            for idx, grp in enumerate(sub[group_col].astype(str).value_counts().index[:6]):
                g_sub = sub[sub[group_col].astype(str) == grp]
                fig.add_trace(
                    go.Scatter(
                        x=g_sub[x_col].tolist(),
                        y=g_sub[y_col].tolist(),
                        mode="markers",
                        name=str(grp),
                        marker=dict(color=STUDIO_PALETTE[idx % len(STUDIO_PALETTE)], opacity=0.72),
                    )
                )
        else:
            fig.add_trace(
                go.Scatter(
                    x=sub[x_col].tolist(),
                    y=sub[y_col].tolist(),
                    mode="markers",
                    marker=dict(color="#1D4ED8", opacity=0.68),
                )
            )
        title = f"{x_col} vs {y_col}"
        _apply_editorial_layout(fig, title, x_title=x_col, y_title=y_col)
    elif chart_type == "box":
        if not y_col:
            raise ValueError("Box plot requires a numeric Y column.")
        sub = pd.DataFrame(
            {
                "g": df[x_col].astype(str),
                "y": pd.to_numeric(df[y_col], errors="coerce").replace([np.inf, -np.inf], np.nan),
            }
        ).dropna()
        top_groups = sub["g"].value_counts().index[:8].tolist()
        fig = go.Figure()
        for idx, grp in enumerate(top_groups):
            vals = sub.loc[sub["g"] == grp, "y"]
            if len(vals) > 500:
                vals = vals.sample(n=500, random_state=42)
            fig.add_trace(
                go.Box(
                    y=vals.tolist(),
                    name=str(grp),
                    marker_color=STUDIO_PALETTE[idx % len(STUDIO_PALETTE)],
                    boxmean=True,
                )
            )
        title = f"{y_col} by {x_col}"
        _apply_editorial_layout(fig, title, x_title=x_col, y_title=y_col)
    else:
        # Default: bar (count of x, or mean of y grouped by x)
        if y_col and pd.api.types.is_numeric_dtype(df[y_col]):
            sub = pd.DataFrame(
                {
                    "x": df[x_col].astype(str),
                    "y": pd.to_numeric(df[y_col], errors="coerce"),
                }
            ).dropna()
            top_x = sub["x"].value_counts().index[:12]
            agg = sub[sub["x"].isin(top_x)].groupby("x")["y"].mean().sort_values(ascending=False)
            fig = go.Figure(
                data=[
                    go.Bar(
                        x=agg.index.tolist(),
                        y=[round(float(v), 3) for v in agg.values.tolist()],
                        marker_color="#0F766E",
                    )
                ]
            )
            title = f"Mean {y_col} by {x_col}"
            _apply_editorial_layout(fig, title, x_title=x_col, y_title=f"Mean {y_col}")
        else:
            vc = df[x_col].dropna().astype(str).value_counts().head(12)
            fig = go.Figure(
                data=[
                    go.Bar(
                        x=vc.index.tolist(),
                        y=vc.values.tolist(),
                        marker_color="#D95D39",
                    )
                ]
            )
            title = f"Count by {x_col}"
            _apply_editorial_layout(fig, title, x_title=x_col, y_title="Count")

    return {
        "id": f"custom_{chart_type}_{x_col}_{y_col or 'none'}",
        "title": title,
        "chart_type": chart_type,
        "category": "custom",
        "caption": f"Custom {chart_type} built from {len(df):,} filtered rows.",
        "figure": _sanitize_for_json(fig.to_dict()),
    }
