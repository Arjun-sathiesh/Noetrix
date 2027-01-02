import os

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")

from pathlib import Path
from uuid import uuid4

import json
import queue
import threading
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile, Request, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse, JSONResponse
from starlette.concurrency import run_in_threadpool
import shutil
from app.core.security import SecurityMiddleware, cancel_job
from pydantic import BaseModel, Field

from app.agents.planner import Objective
from app.agents.supervisor import supervise_ml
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
app = FastAPI(title=settings.app_name, version="0.1.0",
              docs_url=None if settings.production else "/docs",
              redoc_url=None, openapi_url=None if settings.production else "/openapi.json")

app.add_middleware(SecurityMiddleware)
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
    goal: str = Field(min_length=1, max_length=2000)


class TrainAutoMlRequest(BaseModel):
    ml_spec: MlSpec


class TuneModelRequest(BaseModel):
    model_key: str = Field(min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9_-]+$")
    n_trials: int = Field(default=12, ge=1, le=30)
    allow_class_weight: bool = True
    baseline_score: float | None = None
    ml_spec: MlSpec | None = None


class SignupRequest(BaseModel):
    email: str = Field(max_length=254)
    name: str = Field(max_length=100)
    password: str = Field(min_length=12, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=128)


class GoogleAuthRequest(BaseModel):
    id_token: str = Field(max_length=8192)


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


def _public_payload(value):
    if isinstance(value, dict):
        return {key: _public_payload(item) for key, item in value.items()
                if not key.endswith("_path") and key not in ("raw_data_path", "raw_upload_path")}
    if isinstance(value, list):
        return [_public_payload(item) for item in value]
    return value


def _public_state(state):
    data = dict(state)
    for key in ("raw_upload_path", "raw_data_path", "clean_data_path"):
        data.pop(key, None)
    data["artifact_paths"] = {key: "available" for key in data.get("artifact_paths", {})}
    # Internal error payloads may contain parser input or filesystem locations.
    data["errors"] = [{"agent": e.get("agent"), "message": "Processing failed. Review this step."}
                      for e in data.get("errors", [])]
    return data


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


def _session_response(user, request):
    delete_session(request.state.session_token)
    session = create_session(user["id"])
    response = JSONResponse({"user": user, "expires_at": session["expires_at"]})
    cfg = get_settings()
    response.set_cookie("noetrix_session", session["token"], httponly=True,
                        secure=cfg.production or cfg.secure_cookies,
                        samesite="lax", max_age=cfg.session_ttl_days * 86400, path="/")
    return response


@app.post("/auth/signup")
def auth_signup(payload: SignupRequest, request: Request, background: BackgroundTasks):
    from app.core.verification import register
    try:
        register(payload.email, payload.name, payload.password, background)
    except Exception:
        raise HTTPException(503, "Registration is temporarily unavailable.")
    return {"message": "If registration is available, check your email to verify your account."}


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=20, max_length=256)


@app.post("/auth/verify")
def verify_email(payload: VerifyEmailRequest):
    from app.core.verification import verify
    try:
        verify(payload.token)
    except ValueError:
        raise HTTPException(400, "Invalid or expired verification link.")
    return {"message": "Email verified. You can now sign in."}


class RecoveryRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)


class ResetPasswordRequest(VerifyEmailRequest):
    password: str = Field(min_length=12, max_length=128)


@app.post("/auth/recovery")
def recovery(payload: RecoveryRequest, background: BackgroundTasks):
    return _request_account_link(payload.email, "reset", background)


@app.post("/auth/resend-verification")
def resend_verification(payload: RecoveryRequest, background: BackgroundTasks):
    return _request_account_link(payload.email, "verify", background)


def _request_account_link(email, purpose, background):
    from app.core.verification import request_link
    try:
        request_link(email, purpose, background)
    except ValueError:
        raise HTTPException(503, "Email delivery is temporarily unavailable.")
    return {"message": "If this account is eligible, check your email for a link."}


@app.post("/auth/reset-password")
def reset_account_password(payload: ResetPasswordRequest):
    from app.core.verification import reset_password
    try:
        reset_password(payload.token, payload.password)
    except ValueError:
        raise HTTPException(400, "Invalid or expired recovery link.")
    return {"message": "Password updated. Sign in again."}


@app.post("/auth/login")
def auth_login(payload: LoginRequest, request: Request, background: BackgroundTasks):
    try:
        user = authenticate_password(payload.email, payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Operation failed. Check the supplied settings.") from exc
    if get_settings().email_mfa:
        from app.core.verification import begin_login_challenge
        try:
            challenge = begin_login_challenge(user, background)
        except ValueError:
            raise HTTPException(429, "Try again later.")
        return JSONResponse({"challenge": challenge}, status_code=202)
    return _session_response(user, request)


class LoginCodeRequest(BaseModel):
    challenge: str = Field(min_length=20, max_length=128)
    code: str = Field(pattern=r"^\d{8}$")


@app.post("/auth/login-code")
def auth_login_code(payload: LoginCodeRequest, request: Request):
    from app.core.verification import complete_login_challenge
    try:
        user = complete_login_challenge(payload.challenge, payload.code)
    except ValueError:
        raise HTTPException(401, "Invalid or expired sign-in code.")
    return _session_response(user, request)


@app.post("/auth/google")
def auth_google(payload: GoogleAuthRequest, request: Request):
    from app.core.auth import AccountLinkRequired
    try:
        user = verify_and_upsert_google_user(payload.id_token)
    except AccountLinkRequired as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Operation failed. Check the supplied settings.") from exc
    return _session_response(user, request)


@app.post("/auth/logout")
def auth_logout(request: Request):
    delete_session(request.state.session_token)
    response = JSONResponse({"status": "signed_out"})
    response.delete_cookie("noetrix_session", path="/")
    return response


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
    get_orchestrator().checkpointer.delete_thread(run_id)
    directory = ArtifactStore().run_dir(run_id)
    shutil.rmtree(directory)
    deleted = delete_run_record(run_id, user["id"])
    if not deleted:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    return {"deleted": True, "run_id": run_id}


@app.post("/runs")
async def create_run(
    file: UploadFile = File(...),
    objective: Objective = Form("full"),
    allow_cloud_analysis: bool = Form(False),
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

    content = bytearray()
    while chunk := await file.read(1024 * 1024):
        content.extend(chunk)
        if len(content) > get_settings().max_upload_mb * 1024 * 1024:
            await file.close()
            raise HTTPException(status_code=413, detail="File exceeds upload limit.")
    await file.close()
    max_bytes = get_settings().max_upload_mb * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds max upload limit ({settings.max_upload_mb} MB).",
        )

    user = _current_user_optional(authorization)
    from app.core.db import get_conn
    with get_conn() as conn:
        count = conn.execute("SELECT COUNT(*) FROM runs WHERE user_id = ?", (user["id"],)).fetchone()[0]
    if count >= get_settings().max_runs_per_user:
        raise HTTPException(429, "Dataset limit reached. Delete an existing dataset before uploading.")
    run_id = uuid4().hex[:12]
    store = ArtifactStore()
    upload_path = store.save_bytes(run_id, f"upload{ext}", bytes(content))

    initial_state = {
        "run_id": run_id,
        "dataset_name": file.filename,
        "stage": "uploaded",
        "objective": objective,
        "allow_cloud_analysis": allow_cloud_analysis,
        "raw_upload_path": upload_path,
        "artifact_paths": {},
        "errors": [],
        "trace": [],
    }

    graph = get_orchestrator()
    try:
        state = await run_in_threadpool(graph.invoke, initial_state, config=_thread_config(run_id))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Dataset processing failed. Check format and processing limits.") from exc

    upsert_run(run_id, dict(state), user_id=user["id"] if user else None)
    return _public_state(state)


@app.get("/runs/{run_id}")
def get_run(run_id: str):
    """Fetch the current checkpointed (or persisted SQLite) state of a run."""
    state = _get_run_state(run_id)
    if not state:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")
    return _public_state(state)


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
    return _public_payload(store.load_json(target_path))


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
        if len({op.id for op in payload.operations}) != len(payload.operations):
            raise HTTPException(status_code=422, detail="Cleaning operation IDs must be unique.")
        graph.update_state(
            config,
            {"cleaning_plan": [op.model_dump() for op in payload.operations]},
        )

    updated = graph.invoke(None, config=config)
    upsert_run(run_id, dict(updated))
    return _public_state(updated)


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
    """Cross-filter KPIs and dynamic charts using Power BIÃ¢â‚¬â€œstyle slicers."""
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
        raise HTTPException(status_code=400, detail="Operation failed. Check the supplied settings.") from exc


@app.get("/runs/{run_id}/export/clean-csv")
def export_clean_csv(run_id: str):
    """Export the cleaned dataset as CSV for Power BI Desktop, Excel, or Tableau."""
    df, state = _load_clean_df_for_run(run_id)
    name = "noetrix"
    def spreadsheet_safe(value):
        if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@", "\t", "\r")):
            return "'" + value
        return value
    df = df.map(spreadsheet_safe)
    df.columns = [spreadsheet_safe(str(c)) for c in df.columns]
    csv_bytes = df.to_csv(index=False).encode("utf-8-sig")
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{name}_cleaned.csv"'},
    )


def _dispatch_ml(run_id, task, df, **kwargs):
    graph = get_orchestrator()
    config = _thread_config(run_id)
    state = graph.get_state(config).values
    messages = []
    from app.core.model_policy import cloud_allowed
    policy = cloud_allowed.set(state.get("allow_cloud_analysis") is True)
    try:
        return supervise_ml(state, messages, task, df, **kwargs)
    finally:
        cloud_allowed.reset(policy)
        current = graph.get_state(config).values
        graph.update_state(config, {"agent_messages": [*current.get("agent_messages", []), *messages]})
        upsert_run(run_id, dict(graph.get_state(config).values))


@app.post("/runs/{run_id}/automl/frame")
def automl_frame(run_id: str, payload: FrameMlRequest):
    """AutoML proposal phase. Return unapproved settings without starting training."""
    graph = get_orchestrator()
    snapshot = graph.get_state(_thread_config(run_id))
    if not snapshot or not snapshot.values:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")
    summary = snapshot.values.get("schema_summary")
    if not summary:
        raise HTTPException(status_code=400, detail="Dataset schema summary not available.")

    store = ArtifactStore()
    ml_spec, trace_entry = _dispatch_ml(
        run_id, "automl_propose", store.load_parquet(snapshot.values["raw_data_path"]), goal=payload.goal
    )
    graph.update_state(_thread_config(run_id), {"approved_ml_spec": None})
    stale = dict(snapshot.values.get("artifact_paths", {}))
    for name in ("leaderboard", "tuning_result"):
        stale.pop(name, None)
    graph.update_state(_thread_config(run_id), {"artifact_paths": stale})
    spec_path = store.save_json(run_id, "ml_spec.json", ml_spec)
    paths = dict(stale)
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


def _approved_settings(run_id, spec):
    state = get_orchestrator().get_state(_thread_config(run_id)).values
    if not spec.get("confirmed") or state.get("approved_ml_spec") != spec:
        raise HTTPException(409, "Review and approve these exact ML settings before proceeding.")


class CloudConsentRequest(BaseModel):
    allow_cloud_analysis: bool


@app.post("/runs/{run_id}/cloud-consent")
def update_cloud_consent(run_id: str, payload: CloudConsentRequest):
    graph = get_orchestrator()
    config = _thread_config(run_id)
    snapshot = graph.get_state(config)
    if not snapshot or not snapshot.values:
        raise HTTPException(409, "This run is not active in the current server session.")
    from app.agents.planner import send
    messages = list(snapshot.values.get("agent_messages", []))
    send(messages, "user", "supervisor", "request",
         "Cloud analysis consent granted." if payload.allow_cloud_analysis else "Cloud analysis consent withdrawn.")
    graph.update_state(config, {"allow_cloud_analysis": payload.allow_cloud_analysis, "agent_messages": messages})
    upsert_run(run_id, dict(graph.get_state(config).values))
    return {"allow_cloud_analysis": payload.allow_cloud_analysis}


@app.post("/runs/{run_id}/automl/approve")
def approve_ml_settings(run_id: str, payload: TrainAutoMlRequest):
    graph = get_orchestrator()
    config = _thread_config(run_id)
    state = graph.get_state(config).values
    if "ml_spec" not in state.get("artifact_paths", {}):
        raise HTTPException(409, "Prepare ML settings first.")
    spec = payload.ml_spec.model_dump()
    from app.agents.critics import check_ml
    from app.tools.automl import _scoring_config
    columns = {c["name"] for c in state["schema_summary"]["columns"]}
    if (set(spec["excluded_columns"]) - columns
            or _scoring_config(spec["task_type"], spec["metric"])[1] != spec["metric"]
            or (spec["task_type"] != "clustering" and spec["target_column"] not in columns)
            or (spec["task_type"] == "clustering" and spec["target_column"] is not None)
            or not columns.difference(spec["excluded_columns"], {spec["target_column"]})):
        raise HTTPException(422, "Invalid target, features or metric.")
    try:
        check_ml(ArtifactStore().load_parquet(state["raw_data_path"]), spec)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    spec["confirmed"] = True
    paths = dict(state["artifact_paths"])
    for key in ("leaderboard", "tuning_result"):
        paths.pop(key, None)
    graph.update_state(config, {"approved_ml_spec": spec, "artifact_paths": paths})
    upsert_run(run_id, dict(graph.get_state(config).values))
    return {"ml_spec": spec}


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
    _approved_settings(run_id, spec_dict)
    if spec_dict["confirmed"] is not True:
        raise HTTPException(status_code=409, detail="Review and confirm ML settings before training.")
    current_paths = dict(snapshot.values.get("artifact_paths", {}))
    current_paths.pop("leaderboard", None)
    current_paths.pop("tuning_result", None)
    graph.update_state(_thread_config(run_id), {"artifact_paths": current_paths})
    models_dir = store.run_dir(run_id) / "models"

    try:
        results, explanation, trace_entry = _dispatch_ml(
            run_id, "automl", raw_df, spec=spec_dict, models_dir=models_dir
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Operation failed. Check the supplied settings.") from exc

    lb_payload = {"ml_spec": spec_dict, "results": results, "explanation": explanation}
    lb_path = store.save_json(run_id, "leaderboard.json", lb_payload)
    paths = dict(graph.get_state(_thread_config(run_id)).values.get("artifact_paths", {}))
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
    return _public_payload(lb_payload)


@app.post("/runs/{run_id}/automl/train-stream")
def automl_train_stream(run_id: str, payload: TrainAutoMlRequest, request: Request):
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
    _approved_settings(run_id, spec_dict)
    if spec_dict["confirmed"] is not True:
        raise HTTPException(status_code=409, detail="Review and confirm ML settings before training.")
    current_paths = dict(snapshot.values.get("artifact_paths", {}))
    current_paths.pop("leaderboard", None)
    current_paths.pop("tuning_result", None)
    graph.update_state(_thread_config(run_id), {"artifact_paths": current_paths})
    models_dir = store.run_dir(run_id) / "models"
    event_q: queue.Queue[dict | None] = queue.Queue(maxsize=64)
    cancelled = cancel_job.get()
    def publish(event):
        while not cancelled.is_set():
            try:
                event_q.put(event, timeout=0.2)
                return
            except queue.Full:
                continue
        raise ValueError("Job cancelled.")

    def _worker():
        try:
            results, explanation, trace_entry = _dispatch_ml(
                run_id, "automl", raw_df, spec=spec_dict, models_dir=models_dir,
                on_progress=publish,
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
            publish({"type": "complete", "payload": _public_payload(lb_payload)})
        except Exception as exc:
            if not cancelled.is_set():
                publish({"type": "error", "message": "Training failed or exceeded processing limits."})
        finally:
            if not cancelled.is_set():
                publish(None)

    async def _generate():
        from contextvars import copy_context
        context = copy_context()
        thread = threading.Thread(target=lambda: context.run(_worker), daemon=True)
        thread.start()
        try:
            while True:
                if await request.is_disconnected():
                    break
                try:
                    item = await run_in_threadpool(event_q.get, True, 0.2)
                except queue.Empty:
                    continue
                if item is None:
                    break
                yield f"data: {json.dumps(item)}\n\n"
        finally:
            cancelled.set()
            await run_in_threadpool(thread.join, 10)

    return StreamingResponse(
        _generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/runs/{run_id}/automl/models/{model_key}/download")
def download_trained_model(run_id: str, model_key: str):
    """Download a trained joblib pipeline artifact."""
    state = _get_run_state(run_id)
    paths = state.get("artifact_paths", {})
    if "leaderboard" not in paths:
        raise HTTPException(404, "Reviewed model not available.")
    board = ArtifactStore().load_json(paths["leaderboard"])["results"]["leaderboard"]
    if model_key not in {m["key"] for m in board}:
        raise HTTPException(404, "Reviewed model not available.")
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

    _approved_settings(run_id, ml_spec)
    if "leaderboard" not in paths:
        raise HTTPException(409, "Train and review a model before tuning.")
    leaderboard = store.load_json(paths["leaderboard"])["results"]["leaderboard"]
    chosen = next((r for r in leaderboard if r["key"] == payload.model_key), None)
    if chosen is None:
        raise HTTPException(422, "Select a model from the reviewed leaderboard.")
    paths.pop("tuning_result", None)
    graph.update_state(config, {"artifact_paths": paths})
    raw_df = store.load_parquet(raw_path)
    run_dir = store.run_dir(run_id)

    try:
        results, insight, trace_entry = _dispatch_ml(
            run_id, "tuning", raw_df, spec=ml_spec,
            model_key=payload.model_key,
            run_dir=run_dir,
            n_trials=payload.n_trials,
            allow_class_weight=payload.allow_class_weight,
            baseline_score=chosen["cv_score"],
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Operation failed. Check the supplied settings.") from exc

    tune_payload = {"results": results, "insight": insight}
    tune_path = store.save_json(run_id, "tuning_result.json", tune_payload)
    paths["tuning_result"] = tune_path

    trace = list(snapshot.values.get("trace", []))
    trace.append(trace_entry)
    graph.update_state(config, {"artifact_paths": paths, "trace": trace})
    snap_after = graph.get_state(config)
    if snap_after and snap_after.values:
        upsert_run(run_id, dict(snap_after.values))
    return _public_payload(tune_payload)


@app.get("/runs/{run_id}/automl/tuned-model/download")
def download_tuned_model(run_id: str):
    """Download the Optuna-tuned full-dataset joblib pipeline."""
    store = ArtifactStore()
    if "tuning_result" not in _get_run_state(run_id).get("artifact_paths", {}):
        raise HTTPException(404, "Reviewed tuning result not available.")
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
    if "tuning_result" not in _get_run_state(run_id).get("artifact_paths", {}):
        raise HTTPException(404, "Reviewed tuning result not available.")
    path = store.run_dir(run_id) / "predict.py"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Inference script not found.")
    return Response(
        content=path.read_text(encoding="utf-8"),
        media_type="text/x-python; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="predict_{run_id}.py"'},
    )
