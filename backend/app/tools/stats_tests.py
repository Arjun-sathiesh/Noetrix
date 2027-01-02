"""Deterministic Statistical Hypothesis Testing (Step 5) using SciPy."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats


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


def _cohens_d(a: np.ndarray, b: np.ndarray) -> float | None:
    if len(a) < 2 or len(b) < 2:
        return None
    var_a = np.var(a, ddof=1)
    var_b = np.var(b, ddof=1)
    pooled_std = math.sqrt(((len(a) - 1) * var_a + (len(b) - 1) * var_b) / (len(a) + len(b) - 2))
    if pooled_std == 0:
        return None
    return _safe_float((np.mean(a) - np.mean(b)) / pooled_std, 3)


def _effect_label_d(d: float | None) -> str:
    if d is None:
        return "n/a"
    ad = abs(d)
    if ad >= 0.8:
        return "large"
    if ad >= 0.5:
        return "medium"
    if ad >= 0.2:
        return "small"
    return "negligible"


def _effect_label_cramers(v: float | None) -> str:
    if v is None:
        return "n/a"
    if v >= 0.5:
        return "large"
    if v >= 0.3:
        return "medium"
    if v >= 0.1:
        return "small"
    return "negligible"


def _effect_label_eta(eta2: float | None) -> str:
    if eta2 is None:
        return "n/a"
    if eta2 >= 0.14:
        return "large"
    if eta2 >= 0.06:
        return "medium"
    if eta2 >= 0.01:
        return "small"
    return "negligible"


def run_statistical_tests(df: pd.DataFrame, alpha: float = 0.05, *, strict: bool = False) -> dict[str, Any]:
    """
    Run automated hypothesis tests matched to column types:
      - Normality (Shapiro-Wilk / D'Agostino-Pearson)
      - Welch's t-test (binary categorical vs numeric)
      - One-way ANOVA (3-8 group categorical vs numeric)
      - Chi-square independence (low-cardinality categorical pairs)
    """
    numeric_cols = [
        c
        for c in df.columns
        if not pd.api.types.is_bool_dtype(df[c]) and pd.api.types.is_numeric_dtype(df[c])
    ]
    cat_cols = [
        c
        for c in df.columns
        if pd.api.types.is_bool_dtype(df[c])
        or (not pd.api.types.is_numeric_dtype(df[c]) and not pd.api.types.is_datetime64_any_dtype(df[c]))
    ]

    # 1. Normality tests
    normality_tests: list[dict[str, Any]] = []
    for col in numeric_cols[:10]:
        s = pd.to_numeric(df[col], errors="coerce").replace([np.inf, -np.inf], np.nan).dropna()
        if len(s) < 3 or s.nunique() < 2:
            continue
        try:
            if len(s) <= 5000:
                stat, p = stats.shapiro(s.to_numpy())
                test_name = "Shapiro-Wilk"
            elif len(s) >= 20:
                stat, p = stats.normaltest(s.to_numpy())
                test_name = "D'Agostino-Pearson"
            else:
                continue
            p_val = _safe_float(p, 5)
            stat_val = _safe_float(stat, 4)
            if p_val is None or (strict and stat_val is None):
                continue
            is_normal = p_val >= alpha
            normality_tests.append(
                {
                    "test": test_name,
                    "column": col,
                    "n": int(len(s)),
                    "statistic": stat_val,
                    "p_value": p_val,
                    "is_normal": bool(is_normal),
                    "significant": bool(not is_normal),
                    "note": (
                        "Consistent with normal distribution"
                        if is_normal
                        else "Departs from normality (consider median/non-parametric tests)"
                    ),
                }
            )
        except Exception:
            continue

    # Prepare low-cardinality categorical groups
    binary_cats: list[str] = []
    multi_cats: list[str] = []
    chi_cats: list[str] = []
    for col in cat_cols:
        n_uniq = int(df[col].dropna().astype(str).str.strip().replace("", np.nan).dropna().nunique())
        if n_uniq == 2:
            binary_cats.append(col)
            chi_cats.append(col)
        elif 3 <= n_uniq <= 8:
            multi_cats.append(col)
            chi_cats.append(col)
        elif 9 <= n_uniq <= 10:
            chi_cats.append(col)

    # 2. Welch's t-tests (binary categorical vs numeric)
    ttest_results: list[dict[str, Any]] = []
    for cat in binary_cats[:4]:
        groups_series = df[cat].dropna().astype(str).str.strip()
        labels = [str(v) for v in groups_series.value_counts().index[:2]]
        if len(labels) < 2:
            continue
        for num in numeric_cols[:6]:
            sub = pd.DataFrame(
                {
                    "g": df[cat].astype(str).str.strip(),
                    "y": pd.to_numeric(df[num], errors="coerce").replace([np.inf, -np.inf], np.nan),
                }
            ).dropna()
            a = sub.loc[sub["g"] == labels[0], "y"].to_numpy()
            b = sub.loc[sub["g"] == labels[1], "y"].to_numpy()
            if len(a) < 2 or len(b) < 2 or (np.std(a) == 0 and np.std(b) == 0):
                continue
            try:
                stat, p = stats.ttest_ind(a, b, equal_var=False)
                p_val = _safe_float(p, 5)
                if p_val is None or (strict and not np.isfinite(stat)):
                    continue
                d = _cohens_d(a, b)
                ttest_results.append(
                    {
                        "test": "Welch t-test",
                        "categorical": cat,
                        "numeric": num,
                        "groups": labels,
                        "group_means": {
                            labels[0]: _safe_float(np.mean(a), 3),
                            labels[1]: _safe_float(np.mean(b), 3),
                        },
                        "statistic": _safe_float(stat, 4),
                        "p_value": p_val,
                        "significant": bool(p_val < alpha),
                        "effect_size": d,
                        "effect_metric": "Cohen's d",
                        "effect_label": _effect_label_d(d),
                        "note": (
                            f"Significant difference between '{labels[0]}' and '{labels[1]}'"
                            if p_val < alpha
                            else "No statistically significant difference detected"
                        ),
                    }
                )
            except Exception:
                continue

    # 3. One-way ANOVA (3-8 group categorical vs numeric)
    anova_results: list[dict[str, Any]] = []
    for cat in multi_cats[:4]:
        for num in numeric_cols[:6]:
            sub = pd.DataFrame(
                {
                    "g": df[cat].astype(str).str.strip(),
                    "y": pd.to_numeric(df[num], errors="coerce").replace([np.inf, -np.inf], np.nan),
                }
            ).dropna()
            grouped = [grp["y"].to_numpy() for _, grp in sub.groupby("g") if len(grp) >= 2]
            if len(grouped) < 3:
                continue
            if all(np.std(g) == 0 for g in grouped):
                continue
            try:
                stat, p = stats.f_oneway(*grouped)
                p_val = _safe_float(p, 5)
                if p_val is None or (strict and not np.isfinite(stat)):
                    continue
                all_y = np.concatenate(grouped)
                grand_mean = np.mean(all_y)
                ss_between = sum(len(g) * (np.mean(g) - grand_mean) ** 2 for g in grouped)
                ss_total = sum((all_y - grand_mean) ** 2)
                eta2 = _safe_float(ss_between / ss_total, 3) if ss_total > 0 else None
                anova_results.append(
                    {
                        "test": "One-way ANOVA",
                        "categorical": cat,
                        "numeric": num,
                        "n_groups": len(grouped),
                        "statistic": _safe_float(stat, 4),
                        "p_value": p_val,
                        "significant": bool(p_val < alpha),
                        "effect_size": eta2,
                        "effect_metric": "eta-squared",
                        "effect_label": _effect_label_eta(eta2),
                        "note": (
                            f"Mean {num} differs significantly across {cat} groups"
                            if p_val < alpha
                            else f"No significant mean difference across {cat} groups"
                        ),
                    }
                )
            except Exception:
                continue

    # 4. Chi-square tests of independence
    chi2_results: list[dict[str, Any]] = []
    chi_subset = chi_cats[:6]
    for i in range(len(chi_subset)):
        for j in range(i + 1, len(chi_subset)):
            if len(chi2_results) >= 10:
                break
            c1, c2 = chi_subset[i], chi_subset[j]
            sub = df[[c1, c2]].dropna()
            if len(sub) < 5:
                continue
            ct = pd.crosstab(sub[c1].astype(str), sub[c2].astype(str))
            if ct.shape[0] < 2 or ct.shape[1] < 2:
                continue
            try:
                chi2, p, dof, expected = stats.chi2_contingency(ct)
                if strict and expected.min() < 5:
                    continue
                p_val = _safe_float(p, 5)
                if p_val is None or (strict and not np.isfinite(chi2)):
                    continue
                n = int(ct.to_numpy().sum())
                min_dim = min(ct.shape[0] - 1, ct.shape[1] - 1)
                cramers_v = (
                    _safe_float(math.sqrt(chi2 / (n * min_dim)), 3)
                    if n > 0 and min_dim > 0
                    else None
                )
                chi2_results.append(
                    {
                        "test": "Chi-square",
                        "col_a": c1,
                        "col_b": c2,
                        "dof": int(dof),
                        "min_expected": float(expected.min()),
                        "statistic": _safe_float(chi2, 4),
                        "p_value": p_val,
                        "significant": bool(p_val < alpha),
                        "effect_size": cramers_v,
                        "effect_metric": "Cramer's V",
                        "effect_label": _effect_label_cramers(cramers_v),
                        "note": (
                            f"Significant association between '{c1}' and '{c2}'"
                            if p_val < alpha
                            else f"No significant association between '{c1}' and '{c2}'"
                        ),
                    }
                )
            except Exception:
                continue

    # Sort significant results first
    ttest_results.sort(key=lambda r: (not r["significant"], r["p_value"] or 1.0))
    anova_results.sort(key=lambda r: (not r["significant"], r["p_value"] or 1.0))
    chi2_results.sort(key=lambda r: (not r["significant"], r["p_value"] or 1.0))

    total_tests = (
        len(normality_tests) + len(ttest_results) + len(anova_results) + len(chi2_results)
    )
    significant_findings = sum(
        1
        for r in (*ttest_results, *anova_results, *chi2_results)
        if r.get("significant")
    )

    return {
        "alpha": alpha,
        "summary": {
            "total_tests": total_tests,
            "significant_group_or_assoc_findings": significant_findings,
            "non_normal_columns": sum(1 for r in normality_tests if not r["is_normal"]),
        },
        "normality_tests": normality_tests,
        "ttest_results": ttest_results,
        "anova_results": anova_results,
        "chi2_results": chi2_results,
    }
