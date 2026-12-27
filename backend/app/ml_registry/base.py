"""Pluggable Model Registry base contract."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable


@dataclass(frozen=True)
class ModelSpec:
    """Common registry descriptor so new libraries (XGBoost/PyTorch/Prophet) plug in cleanly."""

    key: str
    name: str
    family: str
    library: str
    builder: Callable[[dict[str, Any]], Any]
    default_params: dict[str, Any] = field(default_factory=dict)
    max_rows: int | None = None
    supports_proba: bool = True

    def build(self, params: dict[str, Any] | None = None) -> Any:
        merged = {**self.default_params, **(params or {})}
        return self.builder(merged)
