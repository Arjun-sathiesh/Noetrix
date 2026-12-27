from pathlib import Path
from uuid import uuid4

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from app.core.artifacts import ArtifactStore
from app.core.config import get_settings
from app.core.llm import has_llm_credentials
from app.core.state import CleaningOperation
from app.orchestrator.graph import get_orchestrator
from app.tools.ingestion import SUPPORTED_EXTENSIONS

settings = get_settings()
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


def _thread_config(run_id: str) -> dict:
    return {"configurable": {"thread_id": run_id}}


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "llm_provider": settings.llm_provider,
        "gemini_model": settings.gemini_model,
        "llm_configured": has_llm_credentials(),
    }


@app.post("/runs")
async def create_run(file: UploadFile = File(...)):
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

    return state


@app.get("/runs/{run_id}")
def get_run(run_id: str):
    """Fetch the current checkpointed state of a run."""
    graph = get_orchestrator()
    snapshot = graph.get_state(_thread_config(run_id))
    if not snapshot or not snapshot.values:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")
    return snapshot.values


@app.get("/runs/{run_id}/artifacts/{artifact_name}")
def get_artifact(run_id: str, artifact_name: str):
    """Fetch a JSON or report artifact (profile, eda, stats_tests, charts, insights, report_html, report_md)."""
    graph = get_orchestrator()
    snapshot = graph.get_state(_thread_config(run_id))
    if not snapshot or not snapshot.values:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found.")

    paths = snapshot.values.get("artifact_paths", {})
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

    return graph.invoke(None, config=config)
