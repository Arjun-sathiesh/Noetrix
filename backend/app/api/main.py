import os

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")

from pathlib import Path
from uuid import uuid4

import json
import queue
import threading
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel

from app.agents.automl_agent import run_automl_agent
from app.agents.ml_framing_agent import frame_ml_problem
from app.agents.tuning_explain_agent import run_tuning_agent
from app.core.artifacts import ArtifactStore
from app.core.auth import (
    authenticate_password,
    create_session,
    create_user_with_password,
    delete_session,
    get_user_by_token,
    verify_and_upsert_google_user,
)
from app.core.config import get_settings
from app.core.db import (
    delete_run_record,
    get_run_record,
    init_db,
    list_runs_for_user,
    upsert_run,
)
from app.core.llm import has_llm_credentials
from app.core.state import CleaningOperation, MlSpec
from app.orchestrator.graph import get_orchestrator
from app.tools.dashboard import (
    apply_filters,
    compute_dashboard_snapshot,
    get_dashboard_meta,
)
from app.tools.ingestion import SUPPORTED_EXTENSIONS
from app.tools.visualization import build_custom_chart

settings = get_settings()
init_db()
app = FastAPI(title=settings.app_name, version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ApproveCleaningRequest(BaseModel):
    operations: list[CleaningOperation] | None = None


class DashboardQueryRequest(BaseModel):
    filters: dict[str, list[str]] = {}
    max_charts: int = 20


class CustomChartRequest(BaseModel):
    chart_type: str = "bar"
    x_col: str
    y_col: str | None = None
    group_col: str | None = None
    filters: dict[str, list[str]] = {}


class FrameMlRequest(BaseModel):
    goal: str


class TrainAutoMlRequest(BaseModel):
    ml_spec: MlSpec


class TuneModelRequest(BaseModel):
    model_key: str
    n_trials: int = 12
    allow_class_weight: bool = True
    baseline_score: float | None = None
    ml_spec: MlSpec | None = None


class SignupRequest(BaseModel):
    email: str
    name: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class GoogleAuthRequest(BaseModel):
    id_token: str


def _extract_bearer(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


def _current_user_optional(authorization: str | None) -> dict | None:
    return get_user_by_token(_extract_bearer(authorization))


def _get_run_state(run_id: str) -> dict | None:
    """Read live LangGraph state first, falling back to persisted SQLite snapshot across restarts."""
    graph = get_orchestrator()
    snapshot = graph.get_state(_thread_config(run_id))
    if snapshot and snapshot.values:
        return dict(snapshot.values)
    rec = get_run_record(run_id)
    return rec["state"] if rec else None


def _thread_config(run_id: str) -> dict:
    return {"configurable": {"thread_id": run_id}}


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "llm_provider": settings.llm_provider,
        "gemini_model": settings.gemini_model,
        "llm_configured": has_llm_credentials(),
        "google_oauth_configured": bool(settings.google_client_id),
    }


@app.post("/auth/signup")
def auth_signup(payload: SignupRequest):
    try:
        user = create_user_with_password(payload.email, payload.name, payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    session = create_session(user["id"])
    return {"user": user, "token": session["token"], "expires_at": session["expires_at"]}


@app.post("/auth/login")
def auth_login(payload: LoginRequest):
    try:
        user = authenticate_password(payload.email, payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    session = create_session(user["id"])
    return {"user": user, "token": session["token"], "expires_at": session["expires_at"]}


@app.post("/auth/google")
def auth_google(payload: GoogleAuthRequest):
    try:
        user = verify_and_upsert_google_user(payload.id_token)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    session = create_session(user["id"])
    return {"user": user, "token": session["token"], "expires_at": session["expires_at"]}


@app.post("/auth/logout")
def auth_logout(authorization: str | None = Header(default=None)):
    delete_session(_extract_bearer(authorization))
    return {"status": "signed_out"}


@app.get("/auth/me")
def auth_me(authorization: str | None = Header(default=None)):
    user = _current_user_optional(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated.")
    return {"user": user}


@app.get("/runs")
def list_runs(authorization: str | None = Header(default=None)):
    """List persisted dataset run history (scoped to signed-in user when authenticated)."""
    user = _current_user_optional(authorization)
    runs = list_runs_for_user(user["id"] if user else None)
    return {"runs": runs, "authenticated": user is not None}


@app.delete("/runs/{run_id}")
def delete_run(run_id: str, authorization: str | None = Header(default=None)):
    user = _current_user_optional(authorization)
    deleted = delete_run_record(run_id, user["id"] if user else None)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")
    return {"deleted": True, "run_id": run_id}


@app.post("/runs")
async def create_run(
    file: UploadFile = File(...),
    authorization: str | None = Header(default=None),
):
    """Upload a dataset and run Steps 1-3a until HITL Gate 1 (cleaning approval)."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename.")

    ext = Path(file.filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format {ext!r}. Allowed: {sorted(SUPPORTED_EXTENSIONS)}",
        )

    content = await file.read()
    max_bytes = settings.max_upload_mb * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds max upload limit ({settings.max_upload_mb} MB).",
        )

    user = _current_user_optional(authorization)
    run_id = uuid4().hex[:12]
    store = ArtifactStore()
    upload_path = store.save_bytes(run_id, f"upload{ext}", content)

    initial_state = {
        "run_id": run_id,
        "dataset_name": file.filename,
        "stage": "uploaded",
        "raw_upload_path": upload_path,
        "artifact_paths": {},
        "errors": [],
        "trace": [],
    }

    graph = get_orchestrator()
    try:
        state = graph.invoke(initial_state, config=_thread_config(run_id))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to process dataset: {exc}") from exc

    upsert_run(run_id, dict(state), user_id=user["id"] if user else None)
    return state


@app.get("/runs/{run_id}")
def get_run(run_id: str):
    """Fetch the current checkpointed (or persisted SQLite) state of a run."""
    state = _get_run_state(run_id)
    if not state:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")
    return state


@app.get("/runs/{run_id}/artifacts/{artifact_name}")
def get_artifact(run_id: str, artifact_name: str):
    """Fetch a JSON or report artifact (profile, eda, stats_tests, charts, insights, report_html, report_md)."""
    state = _get_run_state(run_id)
    if not state:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")

    paths = state.get("artifact_paths", {})
    if artifact_name not in paths:
        raise HTTPException(
            status_code=404,
            detail=f"Artifact {artifact_name!r} not available for run {run_id!r}.",
        )

    target_path = Path(paths[artifact_name])
    if artifact_name == "report_html":
        return Response(
            content=target_path.read_text(encoding="utf-8"),
            media_type="text/html; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="noetrix-report-{run_id}.html"'},
        )
    if artifact_name == "report_md":
        return Response(
            content=target_path.read_text(encoding="utf-8"),
            media_type="text/markdown; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="noetrix-report-{run_id}.md"'},
        )

    store = ArtifactStore()
    return store.load_json(target_path)


@app.post("/runs/{run_id}/approve-cleaning")
def approve_cleaning(run_id: str, payload: ApproveCleaningRequest):
    """Resume a paused run after HITL Gate 1 with optional user edits to cleaning ops."""
    graph = get_orchestrator()
    config = _thread_config(run_id)
    snapshot = graph.get_state(config)
    if not snapshot or not snapshot.values:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")

    if snapshot.values.get("stage") != "awaiting_cleaning_approval":
        raise HTTPException(
            status_code=409,
            detail=(
                f"Run {run_id!r} is in stage {snapshot.values.get('stage')!r}, "
                "not awaiting cleaning approval."
            ),
        )

    if payload.operations is not None:
        graph.update_state(
            config,
            {"cleaning_plan": [op.model_dump() for op in payload.operations]},
        )

    updated = graph.invoke(None, config=config)
    upsert_run(run_id, dict(updated))
    return updated


def _load_clean_df_for_run(run_id: str):
    state = _get_run_state(run_id)
    if not state:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")
    path = state.get("clean_data_path") or state.get("raw_data_path")
    if not path:
        raise HTTPException(status_code=404, detail=f"No dataset found for run {run_id!r}.")
    return ArtifactStore().load_parquet(path), state


@app.get("/runs/{run_id}/dashboard-meta")
def dashboard_meta(run_id: str):
    """Return available slicers, numeric columns, and total row counts for the BI dashboard."""
    df, state = _load_clean_df_for_run(run_id)
    meta = get_dashboard_meta(df)
    meta["dataset_name"] = state.get("dataset_name", "dataset")
    meta["run_id"] = run_id
    return meta


@app.post("/runs/{run_id}/dashboard-query")
def dashboard_query(run_id: str, payload: DashboardQueryRequest):
    """Cross-filter KPIs and dynamic charts using Power BI–style slicers."""
    df, _ = _load_clean_df_for_run(run_id)
    return compute_dashboard_snapshot(
        df,
        filters=payload.filters,
        max_charts=min(max(payload.max_charts, 6), 24),
    )


@app.post("/runs/{run_id}/dashboard-custom-chart")
def dashboard_custom_chart(run_id: str, payload: CustomChartRequest):
    """Build an on-the-fly custom Plotly chart from user-selected columns and active slicers."""
    df, _ = _load_clean_df_for_run(run_id)
    filtered = apply_filters(df, payload.filters)
    if filtered.empty:
        raise HTTPException(status_code=400, detail="No rows match the current filters.")
    try:
        return build_custom_chart(
            filtered,
            chart_type=payload.chart_type,
            x_col=payload.x_col,
            y_col=payload.y_col,
            group_col=payload.group_col,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/runs/{run_id}/export/clean-csv")
def export_clean_csv(run_id: str):
    """Export the cleaned dataset as CSV for Power BI Desktop, Excel, or Tableau."""
    df, state = _load_clean_df_for_run(run_id)
    name = Path(state.get("dataset_name", "dataset")).stem
    csv_bytes = df.to_csv(index=False).encode("utf-8-sig")
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{name}_cleaned.csv"'},
    )


@app.post("/runs/{run_id}/automl/frame")
def automl_frame(run_id: str, payload: FrameMlRequest):
    """Agent 6: Convert plain-English ML goal into a validated MlSpec awaiting HITL Gate 2."""
    graph = get_orchestrator()
    snapshot = graph.get_state(_thread_config(run_id))
    if not snapshot or not snapshot.values:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")
    summary = snapshot.values.get("schema_summary")
    if not summary:
        raise HTTPException(status_code=400, detail="Dataset schema summary not available.")

    ml_spec, trace_entry = frame_ml_problem(payload.goal, summary)
    store = ArtifactStore()
    spec_path = store.save_json(run_id, "ml_spec.json", ml_spec)
    paths = dict(snapshot.values.get("artifact_paths", {}))
    paths["ml_spec"] = spec_path

    trace = list(snapshot.values.get("trace", []))
    trace.append(trace_entry)
    graph.update_state(
        _thread_config(run_id),
        {"artifact_paths": paths, "trace": trace},
    )
    snap_after = graph.get_state(_thread_config(run_id))
    if snap_after and snap_after.values:
        upsert_run(run_id, dict(snap_after.values))
    return {"ml_spec": ml_spec, "trace_entry": trace_entry}


@app.post("/runs/{run_id}/automl/train")
def automl_train(run_id: str, payload: TrainAutoMlRequest):
    """Agent 7: Train pluggable model zoo with anti-leakage CV using raw.parquet."""
    graph = get_orchestrator()
    snapshot = graph.get_state(_thread_config(run_id))
    if not snapshot or not snapshot.values:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")

    raw_path = snapshot.values.get("raw_data_path")
    if not raw_path:
        raise HTTPException(status_code=404, detail=f"Raw dataset missing for run {run_id!r}.")

    store = ArtifactStore()
    raw_df = store.load_parquet(raw_path)
    spec_dict = payload.ml_spec.model_dump()
    spec_dict["confirmed"] = True
    models_dir = store.run_dir(run_id) / "models"

    try:
        results, explanation, trace_entry = run_automl_agent(raw_df, spec_dict, models_dir)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    lb_payload = {"ml_spec": spec_dict, "results": results, "explanation": explanation}
    lb_path = store.save_json(run_id, "leaderboard.json", lb_payload)
    paths = dict(snapshot.values.get("artifact_paths", {}))
    paths["leaderboard"] = lb_path

    trace = list(snapshot.values.get("trace", []))
    trace.append(trace_entry)
    graph.update_state(
        _thread_config(run_id),
        {"artifact_paths": paths, "trace": trace},
    )
    snap_after = graph.get_state(_thread_config(run_id))
    if snap_after and snap_after.values:
        upsert_run(run_id, dict(snap_after.values))
    return lb_payload


@app.post("/runs/{run_id}/automl/train-stream")
def automl_train_stream(run_id: str, payload: TrainAutoMlRequest):
    """Agent 7 (SSE): Stream live per-model progress & leaderboard rows as each model finishes."""
    graph = get_orchestrator()
    config = _thread_config(run_id)
    snapshot = graph.get_state(config)
    if not snapshot or not snapshot.values:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")
    raw_path = snapshot.values.get("raw_data_path")
    if not raw_path:
        raise HTTPException(status_code=404, detail=f"Raw dataset missing for run {run_id!r}.")

    store = ArtifactStore()
    raw_df = store.load_parquet(raw_path)
    spec_dict = payload.ml_spec.model_dump()
    spec_dict["confirmed"] = True
    models_dir = store.run_dir(run_id) / "models"
    event_q: queue.Queue[dict | None] = queue.Queue()

    def _worker():
        try:
            results, explanation, trace_entry = run_automl_agent(
                raw_df,
                spec_dict,
                models_dir,
                on_progress=lambda ev: event_q.put(ev),
            )
            lb_payload = {"ml_spec": spec_dict, "results": results, "explanation": explanation}
            lb_path = store.save_json(run_id, "leaderboard.json", lb_payload)
            snap = graph.get_state(config)
            paths = dict((snap.values if snap else {}).get("artifact_paths", {}))
            paths["leaderboard"] = lb_path
            trace = list((snap.values if snap else {}).get("trace", []))
            trace.append(trace_entry)
            graph.update_state(config, {"artifact_paths": paths, "trace": trace})
            snap_after = graph.get_state(config)
            if snap_after and snap_after.values:
                upsert_run(run_id, dict(snap_after.values))
            event_q.put({"type": "complete", "payload": lb_payload})
        except Exception as exc:
            event_q.put({"type": "error", "message": str(exc)})
        finally:
            event_q.put(None)

    def _generate():
        thread = threading.Thread(target=_worker, daemon=True)
        thread.start()
        while True:
            item = event_q.get()
            if item is None:
                break
            yield f"data: {json.dumps(item)}\n\n"

    return StreamingResponse(
        _generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/runs/{run_id}/automl/models/{model_key}/download")
def download_trained_model(run_id: str, model_key: str):
    """Download a trained joblib pipeline artifact."""
    safe_key = "".join(c for c in model_key if c.isalnum() or c in ("_", "-"))
    store = ArtifactStore()
    path = store.run_dir(run_id) / "models" / f"{safe_key}.joblib"
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"Model artifact {safe_key!r} not found.")
    return Response(
        content=path.read_bytes(),
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{safe_key}_{run_id}.joblib"'},
    )


@app.post("/runs/{run_id}/automl/tune")
def automl_tune(run_id: str, payload: TuneModelRequest):
    """Agent 8 (HITL Gate 3): Optuna hyperparameter tuning, explainability & predict.py."""
    graph = get_orchestrator()
    config = _thread_config(run_id)
    snapshot = graph.get_state(config)
    if not snapshot or not snapshot.values:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")

    raw_path = snapshot.values.get("raw_data_path")
    if not raw_path:
        raise HTTPException(status_code=404, detail=f"Raw dataset missing for run {run_id!r}.")

    store = ArtifactStore()
    paths = dict(snapshot.values.get("artifact_paths", {}))

    if payload.ml_spec is not None:
        ml_spec = payload.ml_spec.model_dump()
    elif "leaderboard" in paths:
        ml_spec = store.load_json(paths["leaderboard"]).get("ml_spec")
    elif "ml_spec" in paths:
        ml_spec = store.load_json(paths["ml_spec"])
    else:
        raise HTTPException(status_code=400, detail="No ML specification found. Frame and train a model first.")

    raw_df = store.load_parquet(raw_path)
    run_dir = store.run_dir(run_id)

    try:
        results, insight, trace_entry = run_tuning_agent(
            df=raw_df,
            ml_spec=ml_spec,
            model_key=payload.model_key,
            run_id=run_id,
            run_dir=run_dir,
            n_trials=payload.n_trials,
            allow_class_weight=payload.allow_class_weight,
            baseline_score=payload.baseline_score,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    tune_payload = {"results": results, "insight": insight}
    tune_path = store.save_json(run_id, "tuning_result.json", tune_payload)
    paths["tuning_result"] = tune_path

    trace = list(snapshot.values.get("trace", []))
    trace.append(trace_entry)
    graph.update_state(config, {"artifact_paths": paths, "trace": trace})
    snap_after = graph.get_state(config)
    if snap_after and snap_after.values:
        upsert_run(run_id, dict(snap_after.values))
    return tune_payload


@app.get("/runs/{run_id}/automl/tuned-model/download")
def download_tuned_model(run_id: str):
    """Download the Optuna-tuned full-dataset joblib pipeline."""
    store = ArtifactStore()
    path = store.run_dir(run_id) / "tuned_model.joblib"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Tuned model artifact not found.")
    return Response(
        content=path.read_bytes(),
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="tuned_model_{run_id}.joblib"'},
    )


@app.get("/runs/{run_id}/automl/predict-script/download")
def download_predict_script(run_id: str):
    """Download ready-to-run predict.py inference script."""
    store = ArtifactStore()
    path = store.run_dir(run_id) / "predict.py"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Inference script not found.")
    return Response(
        content=path.read_text(encoding="utf-8"),
        media_type="text/x-python; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="predict_{run_id}.py"'},
    )
