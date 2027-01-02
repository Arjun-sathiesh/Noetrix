"""Terminate isolated parsing and ML workers on cancellation or resource limits."""
import importlib
import multiprocessing
import queue
import time
import os

from app.core.config import get_settings
from app.core.security import cancel_job


def _child(module, name, args, kwargs, output, progress, configuration, allow_cloud):
    os.environ.update(configuration)
    get_settings.cache_clear()
    from app.core.model_policy import cloud_allowed
    cloud_allowed.set(allow_cloud)
    try:
        if progress:
            kwargs["on_progress"] = lambda value: output.put(("progress", value), timeout=2)
        result = getattr(importlib.import_module(module), name)(*args, **kwargs)
        output.put(("result", result), timeout=2)
    except Exception:
        output.put(("error", "Processing failed. Check settings and resource limits."), timeout=2)


def run_task(module, name, *args, on_progress=None, **kwargs):
    import psutil
    cfg = get_settings()
    from app.core.model_policy import cloud_allowed
    ctx = multiprocessing.get_context("spawn")
    output = ctx.Queue(maxsize=32)
    config = {"ARTIFACTS_DIR": str(cfg.resolved_artifacts_dir),
              "DATABASE_PATH": str(cfg.resolved_database_path),
              "MAX_ROWS": str(cfg.max_rows), "MAX_COLUMNS": str(cfg.max_columns),
              "MAX_CELLS": str(cfg.max_cells), "MAX_EXPANDED_MB": str(cfg.max_expanded_mb)}
    process = ctx.Process(target=_child, args=(module, name, args, kwargs, output,
                                              on_progress is not None, config, cloud_allowed.get()), daemon=True)
    process.start()
    cancelled = cancel_job.get()
    deadline = time.monotonic() + cfg.job_timeout_seconds
    next_storage_check = 0
    try:
        while True:
            if cancelled and cancelled.is_set():
                raise ValueError("Processing cancelled.")
            if time.monotonic() >= deadline:
                raise ValueError("Processing exceeded its time limit.")
            if time.monotonic() >= next_storage_check:
                next_storage_check = time.monotonic() + 1
                used = sum(p.stat().st_size for p in cfg.resolved_artifacts_dir.rglob("*") if p.is_file())
                if used > cfg.max_storage_mb * 1024**2:
                    raise ValueError("Storage quota reached.")
            try:
                if psutil.Process(process.pid).memory_info().rss > cfg.job_memory_mb * 1024**2:
                    raise ValueError("Processing exceeded its memory limit.")
            except psutil.NoSuchProcess:
                pass
            try:
                kind, value = output.get(timeout=0.2)
            except queue.Empty:
                if not process.is_alive():
                    raise ValueError("Worker stopped before returning a result.")
                continue
            if kind == "error":
                raise ValueError(value)
            if kind == "result":
                return value
            if on_progress:
                on_progress(value)
    finally:
        if process.is_alive():
            process.terminate()
        process.join(timeout=5)
        if process.is_alive():
            process.kill()
            process.join()
        output.close()
