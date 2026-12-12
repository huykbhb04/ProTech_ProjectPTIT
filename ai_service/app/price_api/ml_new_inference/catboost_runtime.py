"""Load and run the ML-new CatBoost model family."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Mapping

import numpy as np
from catboost import CatBoostRegressor

from .feature_adapter import MLNewFeatureAdapter


class MLNewPredictionError(RuntimeError):
    """Raised when an ML-new artifact cannot serve a prediction."""


class MLNewCatBoostRuntime:
    """Runtime loader for four independently trained ML-new CatBoost models."""

    SEGMENTS = ("room", "mini_apartment", "house", "apartment")

    def __init__(self, model_root: str | Path) -> None:
        self.model_root = Path(model_root)
        self.models: dict[str, CatBoostRegressor] = {}
        self.metadata: dict[str, dict[str, Any]] = {}
        self.adapters: dict[str, MLNewFeatureAdapter] = {}
        self.errors: dict[str, str] = {}
        self.ready = False

    def load(self) -> None:
        self.models = {}
        self.metadata = {}
        self.adapters = {}
        self.errors = {}
        for segment in self.SEGMENTS:
            try:
                segment_dir = self.model_root / segment
                metadata_path = segment_dir / "metadata.json"
                model_path = segment_dir / "model.cbm"
                if not metadata_path.is_file() or not model_path.is_file():
                    raise FileNotFoundError(f"missing model or metadata for {segment}")
                metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
                if metadata.get("segment") != segment:
                    raise ValueError(f"metadata segment mismatch for {segment}")
                model = CatBoostRegressor()
                model.load_model(str(model_path))
                adapter = MLNewFeatureAdapter(metadata)
                if list(model.feature_names_) != adapter.columns:
                    raise ValueError(f"model feature order mismatch for {segment}")
                self.models[segment] = model
                self.metadata[segment] = metadata
                self.adapters[segment] = adapter
            except Exception as exc:
                self.errors[segment] = f"{type(exc).__name__}: {exc}"
        self.ready = len(self.models) == len(self.SEGMENTS) and not self.errors

    def status_summary(self) -> dict[str, Any]:
        return {
            "ready": self.ready,
            "model_root": str(self.model_root),
            "enabled_segments": sorted(self.models),
            "not_ready_segments": [segment for segment in self.SEGMENTS if segment not in self.models],
            "errors": self.errors,
            "selected_candidates": {
                segment: self.metadata[segment].get("selected_candidate")
                for segment in self.models
            },
        }

    def predict(self, payload: Mapping[str, Any]) -> dict[str, Any]:
        if not self.ready:
            raise MLNewPredictionError(f"ML-new runtime is not ready: {self.errors}")
        segment = MLNewFeatureAdapter.segment_from_payload(payload)
        if segment not in self.models:
            raise MLNewPredictionError(f"ML-new segment is not loaded: {segment}")
        frame, quality = self.adapters[segment].build(payload)
        model = self.models[segment]
        metadata = self.metadata[segment]
        prediction = float(model.predict(frame)[0])
        if metadata.get("selected_config", {}).get("log_target"):
            prediction = float(np.expm1(prediction))
        if not np.isfinite(prediction) or prediction < 0:
            raise MLNewPredictionError(f"invalid ML-new prediction: {prediction}")
        predicted_price = int(round(prediction / 50_000) * 50_000)
        predicted_price = max(500_000, min(predicted_price, 80_000_000))
        low = int(round(predicted_price * 0.90 / 50_000) * 50_000)
        high = int(round(predicted_price * 1.10 / 50_000) * 50_000)
        return {
            "predicted_price_vnd": predicted_price,
            "price_range": {
                "low": low,
                "high": high,
                "min_price": low,
                "max_price": high,
                "low_display": f"{low:,} VNĐ",
                "high_display": f"{high:,} VNĐ",
                "method": "fixed_10_percent_heuristic_not_calibrated",
                "calibrated": False,
                "coverage": None,
                "warning": "Khoảng giá ±10% là heuristic, chưa được hiệu chỉnh độc lập.",
            },
            "input_quality": quality,
            "model_info": {
                "tier": "ml_new_catboost",
                "model_type": "ml_new_catboost",
                "model_name": f"Smart PropTech ML-new CatBoost ({segment})",
                "model_version": "ml_new_catboost_20261212",
                "segment": segment,
                "selected_candidate": metadata.get("selected_candidate"),
                "feature_count": len(metadata.get("feature_columns", [])),
                "dataset_rows": metadata.get("rows"),
                "seed": metadata.get("seed"),
                "fallback_used": False,
                "fallback_reason": None,
            },
        }
