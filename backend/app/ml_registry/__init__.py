"""Pluggable Model Registry lookup keyed by task_type."""

from __future__ import annotations

from app.ml_registry.base import ModelSpec
from app.ml_registry.classification import get_classification_models
from app.ml_registry.clustering import get_clustering_models
from app.ml_registry.regression import get_regression_models


def get_models_for_task(task_type: str) -> list[ModelSpec]:
    if task_type in {"binary_cls", "multiclass_cls"}:
        return get_classification_models()
    if task_type == "regression":
        return get_regression_models()
    if task_type == "clustering":
        return get_clustering_models()
    raise ValueError(f"Unsupported task_type: {task_type!r}")
