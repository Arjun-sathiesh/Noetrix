import json
from pathlib import Path

import numpy as np
import pandas as pd
from tests.helpers import TestClient, approve as approve_ml

from app.api.main import app
from app.tools.eda import compute_eda
from app.tools.reporting import verify_numbers_against_artifacts
from app.tools.stats_tests import run_statistical_tests
from app.tools.visualization import build_charts


def _build_realistic_sales_df() -> pd.DataFrame:
    rng = np.random.default_rng(42)
    n = 80
    segment = rng.choice(["Enterprise", "SMB", "Startup"], size=n, p=[0.3, 0.45, 0.25])
    churned = rng.choice(["Yes", "No"], size=n, p=[0.35, 0.65])
    marketing_spend = rng.normal(5000, 1200, size=n).clip(1000, 12000)
    # Strong positive correlation with revenue
    revenue = marketing_spend * 3.1 + rng.normal(0, 1500, size=n) + np.where(segment == "Enterprise", 8000, 0)
    region = rng.choice(["North", "South", "East", "West"], size=n)
    return pd.DataFrame(
        {
            "segment": segment,
            "region": region,
            "churned": churned,
            "marketing_spend": np.round(marketing_spend, 2),
            "revenue": np.round(revenue, 2),
            "tenure_months": rng.integers(1, 48, size=n),
        }
    )


def test_eda_correlations_and_stats_tests_on_realistic_data():
    df = _build_realistic_sales_df()
    eda = compute_eda(df)
    stats_res = run_statistical_tests(df)

    # Strong positive correlation between marketing_spend and revenue
    pairs = eda["correlations"]["strong_pairs"]
    assert len(pairs) >= 1
    top = pairs[0]
    assert {top["col_a"], top["col_b"]} == {"marketing_spend", "revenue"}
    assert top["pearson_r"] > 0.55

    # ANOVA should detect revenue difference across segments
    assert any(
        r["categorical"] == "segment" and r["numeric"] == "revenue" and r["significant"]
        for r in stats_res["anova_results"]
    )
    assert stats_res["summary"]["total_tests"] > 0


def test_visualization_produces_strict_json_plotly_specs():
    df = _build_realistic_sales_df()
    eda = compute_eda(df)
    stats_res = run_statistical_tests(df)
    charts = build_charts(df, eda, stats_res)

    assert len(charts) >= 4
    types = {c["chart_type"] for c in charts}
    assert "histogram" in types
    assert "heatmap" in types
    assert "scatter" in types

    # Strict RFC-8259 JSON check (forbid NaN/Infinity)
    serialized = json.dumps(charts, allow_nan=False)
    assert len(serialized) > 100


def test_edge_case_all_categorical_and_tiny_datasets():
    # All-categorical dataset should run cleanly without crashing
    cat_df = pd.DataFrame(
        {
            "color": ["red", "blue", "red", "green", "blue", "red"] * 4,
            "shape": ["circle", "square", "circle", "triangle", "square", "circle"] * 4,
        }
    )
    eda = compute_eda(cat_df)
    stats_res = run_statistical_tests(cat_df)
    charts = build_charts(cat_df, eda, stats_res)
    assert eda["numeric_columns"] == []
    assert len(stats_res["chi2_results"]) == 1
    assert len(charts) >= 1
    json.dumps(charts, allow_nan=False)

    # Single-row dataset should gracefully yield empty tests/charts without exceptions
    tiny_df = pd.DataFrame({"a": [10.0], "b": ["only"]})
    eda_tiny = compute_eda(tiny_df)
    stats_tiny = run_statistical_tests(tiny_df)
    charts_tiny = build_charts(tiny_df, eda_tiny, stats_tiny)
    assert stats_tiny["summary"]["total_tests"] == 0
    assert charts_tiny == []


def test_grounding_verifier_scores_verified_and_unverified_numbers():
    profile = {"row_count": 80, "duplicate_rows": 0}
    eda = {"row_count": 80, "correlations": {"strong_pairs": [{"pearson_r": 0.91}]}}
    stats_res = {"summary": {"total_tests": 12}}

    good_insights = {
        "executive_summary": "Analyzed 80 rows with 12 tests and correlation 0.91.",
        "key_insights": ["Strong correlation of 0.91 observed."],
    }
    res_good = verify_numbers_against_artifacts(good_insights, eda, stats_res, profile)
    assert res_good["grounding_score_pct"] == 100.0
    assert res_good["unverified_numbers"] == []

    bad_insights = {
        "executive_summary": "Revenue jumped 777% across 80 rows.",
    }
    res_bad = verify_numbers_against_artifacts(bad_insights, eda, stats_res, profile)
    assert "777%" in res_bad["unverified_numbers"]
    assert res_bad["grounding_score_pct"] < 100.0


def test_fastapi_full_8_step_pipeline_and_report_downloads(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path / "slice3_artifacts"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    from app.core.config import get_settings

    get_settings.cache_clear()

    df = _build_realistic_sales_df()
    csv_bytes = df.to_csv(index=False).encode("utf-8")

    client = TestClient(app)
    upload = client.post("/runs", files={"file": ("sales.csv", csv_bytes, "text/csv")})
    assert upload.status_code == 200
    run_id = upload.json()["run_id"]
    plan = upload.json()["cleaning_plan"]

    approve = client.post(f"/runs/{run_id}/approve-cleaning", json={"operations": plan})
    assert approve.status_code == 200
    state = approve.json()
    assert state["stage"] == "report_ready"
    assert state["grounding_check"]["grounding_score_pct"] >= 90.0
    assert len(state["charts_meta"]) >= 4

    # All JSON & downloadable report artifacts resolve cleanly
    for name in ("eda", "stats_tests", "charts", "insights"):
        r = client.get(f"/runs/{run_id}/artifacts/{name}")
        assert r.status_code == 200

    html_resp = client.get(f"/runs/{run_id}/artifacts/report_html")
    assert html_resp.status_code == 200
    assert "text/html" in html_resp.headers["content-type"]
    assert "sales.csv" in html_resp.text

    md_resp = client.get(f"/runs/{run_id}/artifacts/report_md")
    assert md_resp.status_code == 200
    assert "text/markdown" in md_resp.headers["content-type"]
    assert "# Noetrix Analytics Report" in md_resp.text

    # Dashboard meta, cross-filtering, custom chart & clean CSV export
    meta_resp = client.get(f"/runs/{run_id}/dashboard-meta")
    assert meta_resp.status_code == 200
    assert meta_resp.json()["total_rows"] == len(df)
    assert len(meta_resp.json()["slicers"]) >= 1

    q_resp = client.post(
        f"/runs/{run_id}/dashboard-query",
        json={"filters": {"segment": ["Enterprise"]}, "max_charts": 20},
    )
    assert q_resp.status_code == 200
    q_data = q_resp.json()
    assert 0 < q_data["filtered_rows"] < len(df)
    assert len(q_data["charts"]) >= 1

    custom_resp = client.post(
        f"/runs/{run_id}/dashboard-custom-chart",
        json={
            "chart_type": "scatter",
            "x_col": "marketing_spend",
            "y_col": "revenue",
            "group_col": "segment",
            "filters": {},
        },
    )
    assert custom_resp.status_code == 200
    assert custom_resp.json()["category"] == "custom"

    csv_resp = client.get(f"/runs/{run_id}/export/clean-csv")
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]


def test_wide_dataset_generates_more_than_six_charts():
    rng = np.random.default_rng(7)
    n = 120
    data = {f"num_{i}": rng.normal(i * 10, 5, size=n) for i in range(6)}
    # Make strong correlations
    data["num_1"] = data["num_0"] * 1.4 + rng.normal(0, 1, size=n)
    data["num_2"] = -data["num_0"] * 0.9 + rng.normal(0, 1.5, size=n)
    for i in range(6):
        data[f"cat_{i}"] = rng.choice(["A", "B", "C", "D"], size=n)
    df = pd.DataFrame(data)
    eda = compute_eda(df)
    stats_res = run_statistical_tests(df)
    charts = build_charts(df, eda, stats_res, max_charts=20)
    assert len(charts) > 10
    assert len(charts) <= 20
    categories = {c["category"] for c in charts}
    assert "distribution" in categories
    assert "categorical" in categories
    assert "correlation" in categories
