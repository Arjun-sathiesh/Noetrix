import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from tests.helpers import TestClient, approve as approve_ml

from app.api.main import app
from app.core.artifacts import ArtifactStore
from app.core.state import CleaningOperation
from app.orchestrator.graph import build_noetrix_graph
from app.agents.cleaning_agent import _merge_hybrid_plan
from app.tools.cleaning import (
    apply_cleaning_plan,
    build_heuristic_cleaning_plan,
    validate_cleaning_operations,
)
from app.tools.ingestion import load_dataset_with_meta
from app.tools.profiling import profile_dataframe


MESSY_REAL_WORLD_CSV = (
    "\ufeffid;age;salary;discount;city;signup_date;empty_col;const_col;churn;city\n"
    '1;25;"$50,000.00";10%; New  York ;2024-01-01;;X;0;NY\n'
    '2;N/A;"$120,000.50";15%;boston;2024-01-02;;X;1;MA\n'
    '3;30;"$52,000";-;Boston;2024-01-03;;X;0;MA\n'
    '4;35;"$51,000";20%;?;2024-01-04;;X;0;IL\n'
    '5;40;"$49,000";5%;chicago;2024-01-05;;X;1;IL\n'
    '6;28;"$50,500";12%;Chicago;2024-01-06;;X;0;IL\n'
    '7;32;"$53,000";8%;new york;2024-01-07;;X;0;NY\n'
    '8;29;"$51,500";11%;Boston;2024-01-08;;X;0;MA\n'
    '9;31;"$49,500";9%;New York;2024-01-09;;X;1;NY\n'
    '10;33;"$999,999";14%;Chicago;2024-01-10;;X;0;IL\n'
    '11;27;"$50,200";10%;Boston;2024-01-11;;X;0;MA\n'
    '11;27;"$50,200";10%;Boston;2024-01-11;;X;0;MA\n'
    ";;;;;;;;;\n"
)


@pytest.fixture
def messy_semicolon_csv(tmp_path: Path) -> Path:
    path = tmp_path / "messy_real_world.csv"
    path.write_text(MESSY_REAL_WORLD_CSV, encoding="utf-8")
    return path


def test_real_world_ingestion_bom_semicolon_dup_headers_empty_rows(messy_semicolon_csv: Path):
    df, meta = load_dataset_with_meta(messy_semicolon_csv)

    assert meta["delimiter"] == ";"
    assert meta["renamed_headers"] == 1  # duplicate 'city' -> 'city_2'
    assert meta["empty_rows_dropped"] == 1
    assert "city_2" in df.columns
    assert "id" in df.columns  # BOM stripped cleanly
    assert len(df) == 12


def test_real_world_profiling_detects_all_issues(messy_semicolon_csv: Path):
    df, _ = load_dataset_with_meta(messy_semicolon_csv)
    profile = profile_dataframe(df)
    col_map = {c["name"]: c for c in profile["columns"]}

    assert profile["duplicate_rows"] == 1
    assert col_map["empty_col"]["is_all_null"] is True
    assert col_map["const_col"]["is_constant"] is True
    assert col_map["salary"]["role"] == "numeric_string"
    assert col_map["discount"]["role"] == "numeric_string"
    assert col_map["age"]["missing_count"] == 1  # 'N/A' parsed as real null on ingestion
    assert col_map["discount"]["disguised_nulls"] == 1  # '-' placeholder
    assert col_map["city"]["disguised_nulls"] == 1  # '?' placeholder
    assert col_map["city"]["has_whitespace_issues"] is True
    assert col_map["city"]["has_mixed_case_duplicates"] is True
    assert col_map["signup_date"]["role"] == "datetime_string"
    assert "churn" in profile["candidate_targets"]


def test_real_world_cleaning_pipeline_end_to_end(messy_semicolon_csv: Path):
    df, _ = load_dataset_with_meta(messy_semicolon_csv)
    profile = profile_dataframe(df)
    ops = build_heuristic_cleaning_plan(profile)

    cleaned, audit_log = apply_cleaning_plan(df, ops)

    assert len(cleaned) == 11  # duplicate removed
    assert "empty_col" not in cleaned.columns
    assert "const_col" not in cleaned.columns
    assert pd.api.types.is_numeric_dtype(cleaned["salary"])
    assert pd.api.types.is_numeric_dtype(cleaned["discount"])
    assert pd.api.types.is_numeric_dtype(cleaned["age"])
    assert pd.api.types.is_datetime64_any_dtype(cleaned["signup_date"])
    assert cleaned["age"].isna().sum() == 0
    assert cleaned["city"].isna().sum() == 0
    assert set(cleaned["city"].unique()).issubset({"New York", "Boston", "Chicago"})
    assert all(entry["status"] == "applied" for entry in audit_log)


def test_infinite_values_and_single_row_edge_cases():
    # Infinite values
    df_inf = pd.DataFrame(
        {
            "metric": [1.0, 2.0, np.inf, 4.0, -np.inf, 6.0, 7.0, 8.0, 9.0, 10.0],
            "group": ["a", "b"] * 5,
        }
    )
    prof_inf = profile_dataframe(df_inf)
    assert any(f["issue"] == "infinite_values" for f in prof_inf["quality_flags"])
    ops = build_heuristic_cleaning_plan(prof_inf)
    cleaned, _ = apply_cleaning_plan(df_inf, ops)
    assert not np.isinf(cleaned["metric"].to_numpy()).any()
    assert cleaned["metric"].isna().sum() == 0

    # Single-row dataset should not crash profiler or cleaner
    df_one = pd.DataFrame({"x": [42], "name": ["Alice"]})
    prof_one = profile_dataframe(df_one)
    assert prof_one["row_count"] == 1
    assert prof_one["column_count"] == 2


def test_mixed_object_parquet_serialization_and_jsonl(tmp_path: Path):
    mixed_df = pd.DataFrame({"mixed": [1, "two", 3.5, None, "N/A"], "ok": [1, 2, 3, 4, 5]})
    store = ArtifactStore(base_dir=tmp_path / "store")
    p = store.save_parquet("mix_run", "raw.parquet", mixed_df)
    loaded = store.load_parquet(p)
    assert len(loaded) == 5

    jsonl_path = tmp_path / "events.jsonl"
    jsonl_path.write_text(
        '\n'.join(json.dumps({"a": i, "b": f"val_{i}"}) for i in range(4)),
        encoding="utf-8",
    )
    df_jsonl, meta = load_dataset_with_meta(jsonl_path)
    assert meta["format"] == "jsonl"
    assert len(df_jsonl) == 4


def test_validate_cleaning_operations_blocks_hallucinations():
    ops = [
        CleaningOperation(id="x1", action="drop_column", column="ghost_col", reason="fake"),
        CleaningOperation(id="x2", action="impute_numeric_median", column="age", reason="real"),
        CleaningOperation(id="x3", action="drop_duplicates", column="ignored", reason="dedup"),
    ]
    validated = validate_cleaning_operations(ops, valid_columns={"age", "city"})
    assert len(validated) == 2
    assert validated[0].id == "op_1"
    assert validated[0].action == "drop_duplicates"
    assert validated[0].column is None
    assert validated[1].id == "op_2"
    assert validated[1].column == "age"


def test_hybrid_cleaning_merge_preserves_llm_and_restores_missed_ops():
    llm_ops = [
        CleaningOperation(
            id="l1",
            action="impute_numeric_mean",
            column="age",
            reason="LLM chose mean for symmetric age",
            approved=True,
        ),
        CleaningOperation(
            id="l2",
            action="drop_column",
            column="empty_col",
            reason="Completely empty",
            approved=True,
        ),
    ]
    baseline_ops = [
        # Same (age, impute) category -> must NOT conflict with LLM's mean choice
        CleaningOperation(
            id="b1",
            action="impute_numeric_median",
            column="age",
            reason="Baseline median",
            approved=True,
        ),
        # Missed critical op -> restored with approved=True
        CleaningOperation(
            id="b2",
            action="drop_duplicates",
            column=None,
            reason="Remove 2 duplicate rows",
            approved=True,
        ),
        # Missed optional judgment op -> restored with approved=False
        CleaningOperation(
            id="b3",
            action="clip_outliers_iqr",
            column="salary",
            reason="Clip extreme salaries",
            approved=True,
        ),
        # Belongs to dropped column -> must NOT be restored
        CleaningOperation(
            id="b4",
            action="impute_categorical_unknown",
            column="empty_col",
            reason="Should be ignored since empty_col is dropped",
            approved=True,
        ),
    ]

    merged, crit, opt = _merge_hybrid_plan(llm_ops, baseline_ops)
    assert crit == 1
    assert opt == 1
    assert len(merged) == 4
    by_col_action = {(o.column, o.action): o for o in merged}
    assert ("age", "impute_numeric_mean") in by_col_action
    assert ("age", "impute_numeric_median") not in by_col_action
    assert by_col_action[(None, "drop_duplicates")].approved is True
    assert by_col_action[("salary", "clip_outliers_iqr")].approved is False
    assert ("empty_col", "impute_categorical_unknown") not in by_col_action


def test_langgraph_hitl_pause_and_resume(messy_semicolon_csv: Path, tmp_path: Path, monkeypatch):
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path / "artifacts"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    from app.core.config import get_settings

    get_settings.cache_clear()

    graph = build_noetrix_graph()
    config = {"configurable": {"thread_id": "run_hitl_test"}}

    paused = graph.invoke(
        {
            "run_id": "run_hitl_test",
            "dataset_name": "messy_real_world.csv",
            "stage": "uploaded",
            "raw_upload_path": str(messy_semicolon_csv),
            "artifact_paths": {},
            "errors": [],
            "trace": [],
        },
        config=config,
    )
    assert paused["stage"] == "awaiting_cleaning_approval"
    assert paused["hitl_pending"]["gate"] == "cleaning_approval"
    assert len(paused["cleaning_plan"]) > 0

    ops = [CleaningOperation(**op) for op in paused["cleaning_plan"]]
    ops[-1].approved = False
    graph.update_state(config, {"cleaning_plan": [op.model_dump() for op in ops]})

    finished = graph.invoke(None, config=config)
    assert finished["stage"] == "report_ready"
    assert finished["cleaning_approved"] is True
    assert finished["hitl_pending"] is None
    assert Path(finished["clean_data_path"]).exists()
    assert any(entry["status"] == "skipped_by_user" for entry in finished["cleaning_log"])
    assert "eda" in finished["artifact_paths"]
    assert "stats_tests" in finished["artifact_paths"]
    assert "charts" in finished["artifact_paths"]
    assert "report_html" in finished["artifact_paths"]


def test_fastapi_end_to_end_upload_artifact_and_approve(
    messy_semicolon_csv: Path, tmp_path: Path, monkeypatch
):
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path / "api_artifacts"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    from app.core.config import get_settings

    get_settings.cache_clear()

    client = TestClient(app)

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["llm_provider"] == "gemini"

    upload_resp = client.post(
        "/runs",
        files={"file": ("messy_real_world.csv", messy_semicolon_csv.read_bytes(), "text/csv")},
    )
    assert upload_resp.status_code == 200
    data = upload_resp.json()
    run_id = data["run_id"]
    assert data["stage"] == "awaiting_cleaning_approval"

    profile_resp = client.get(f"/runs/{run_id}/artifacts/profile")
    assert profile_resp.status_code == 200
    assert profile_resp.json()["duplicate_rows"] == 1

    approve_resp = client.post(
        f"/runs/{run_id}/approve-cleaning",
        json={"operations": data["cleaning_plan"]},
    )
    assert approve_resp.status_code == 200
    assert approve_resp.json()["stage"] == "report_ready"

    log_resp = client.get(f"/runs/{run_id}/artifacts/cleaning_log")
    assert log_resp.status_code == 200
    assert len(log_resp.json()) > 0
