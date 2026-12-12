"""Unified V6 Inference Runtime for Smart PropTech."""
from __future__ import annotations

import json
import pickle
import re
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from app.artifacts.v6_fallback.bundle.inference.v6_builder_v3_1 import V6FeatureBuilderV31
from app.artifacts.v6_fallback.bundle.inference.v6_contract import V6_FOUNDATION_CONTRACT


class SegmentNotReadyError(RuntimeError):
    """Raised when a requested property segment is NOT_READY in V6."""

    def __init__(self, segment: str, reason: str, status: str = "NOT_READY") -> None:
        super().__init__(reason)
        self.segment = segment
        self.reason = reason
        self.status = status


class V6InferenceRuntime:
    """Loads packaged V6 segment models and performs contract-compliant inference."""

    READY_STATUSES = {"READY", "READY_WITH_TAIL_LIMITATION", "RESEARCH_READY"}

    def __init__(self, bundle_dir: str | Path) -> None:
        self.bundle_dir = Path(bundle_dir)
        self.manifest: dict[str, Any] = {}
        self.loaded_segments: dict[str, dict[str, Any]] = {}
        self.segment_errors: dict[str, str] = {}
        self.ready: bool = False

    def load(self) -> None:
        manifest_path = self.bundle_dir / "v6_manifest.json"
        if not manifest_path.exists():
            raise FileNotFoundError(f"V6 manifest not found: {manifest_path}")
        self.manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        self.loaded_segments = {}
        self.segment_errors = {}

        for seg_name, seg_cfg in self.manifest.get("segments", {}).items():
            status = seg_cfg.get("status", "NOT_READY")
            if status not in self.READY_STATUSES:
                continue
            pkl_path = self.bundle_dir / seg_cfg["artifact"]
            try:
                if not pkl_path.exists():
                    raise FileNotFoundError(f"Artifact missing: {pkl_path}")
                with open(pkl_path, "rb") as f:
                    artifact = pickle.load(f)
                profile_id = artifact["profile_id"]
                V6_FOUNDATION_CONTRACT.assert_compatible(profile_id, artifact["feature_fingerprint"])
                builder = V6FeatureBuilderV31(profile_id=profile_id)
                builder.load_state_dict(artifact["builder_state"])
                profile = V6_FOUNDATION_CONTRACT.profile(profile_id)
                additional_cat = list(artifact.get("additional_categorical_features", []))
                additional_num = list(artifact.get("additional_numerical_features", []))
                self.loaded_segments[seg_name] = {
                    "config": seg_cfg,
                    "artifact": artifact,
                    "builder": builder,
                    "profile": profile,
                    "cat_cols": list(profile.categorical_features) + additional_cat,
                    "num_cols": list(profile.numerical_features) + list(profile.target_derived_features) + additional_num,
                }
            except Exception as exc:
                self.segment_errors[seg_name] = f"{type(exc).__name__}: {exc}"

        self.ready = len(self.loaded_segments) > 0 and len(self.segment_errors) == 0

    def status_summary(self) -> dict[str, Any]:
        segments_info: dict[str, Any] = {}
        for seg_name, seg_cfg in self.manifest.get("segments", {}).items():
            entry = {
                "profile_id": seg_cfg.get("profile_id"),
                "status": seg_cfg.get("status"),
                "loaded": seg_name in self.loaded_segments,
            }
            if seg_name in self.loaded_segments:
                entry["algorithm"] = seg_cfg.get("algorithm")
                entry["config_id"] = seg_cfg.get("config_id")
                entry["retransformation"] = seg_cfg.get("retransformation")
            if seg_cfg.get("reason"):
                entry["reason"] = seg_cfg["reason"]
            if seg_name in self.segment_errors:
                entry["load_error"] = self.segment_errors[seg_name]
            segments_info[seg_name] = entry

        return {
            "version": self.manifest.get("version", "v6"),
            "contract_version": self.manifest.get("contract_version", V6_FOUNDATION_CONTRACT.version),
            "builder_lifecycle_version": self.manifest.get("builder_lifecycle_version", "v6_builder_v3_1"),
            "ready": self.ready,
            "enabled_segments": list(self.loaded_segments.keys()),
            "not_ready_segments": [
                k for k, v in self.manifest.get("segments", {}).items()
                if v.get("status") not in self.READY_STATUSES
            ],
            "segment_errors": self.segment_errors,
            "segments": segments_info,
        }

    def _build_raw_row(self, payload: dict[str, Any]) -> pd.DataFrame:
        ward_raw = str(payload.get("ward") or "").strip()
        ward_valid = bool(ward_raw) and ward_raw.lower() not in {"chưa rõ", "unknown", "nan", "none", "null"}

        def _opt_num(key: str) -> float:
            val = payload.get(key)
            if val is None or val == "":
                return float("nan")
            return float(val)

        row = {
            "property_type": payload["room_type"],
            "district": payload["district"],
            "ward": ward_raw if ward_valid else np.nan,
            "ward_source": "structured" if ward_valid else "unknown",
            "ward_confidence": 1.0 if ward_valid else 0.0,
            "is_ward_missing": 0 if ward_valid else 1,
            "furniture_level": payload.get("furniture_level") or "unknown",
            "alley_type": payload.get("alley_type") or "unknown",
            "area_m2": _opt_num("area_m2"),
            "bedrooms": _opt_num("bedrooms"),
            "bathrooms": _opt_num("bathrooms"),
            "floor": _opt_num("floor"),
            "total_floors": _opt_num("total_floors"),
            "has_ac": _opt_num("has_ac"),
            "has_water_heater": _opt_num("has_water_heater"),
            "has_parking": _opt_num("has_parking"),
            "has_wifi": _opt_num("has_wifi"),
            "has_elevator": _opt_num("has_elevator"),
            "has_balcony": _opt_num("has_balcony"),
            "has_private_bathroom": _opt_num("has_private_bathroom"),
            "has_fingerprint": _opt_num("has_fingerprint"),
            "has_loft": _opt_num("has_loft"),
            "free_hours": _opt_num("free_hours"),
            "has_washing_machine": _opt_num("has_washing_machine"),
            "has_fridge": _opt_num("has_fridge"),
        }
        return pd.DataFrame([row])

    def _apply_retransformation(self, prediction: float, policy: dict[str, Any], target_transformation: str = "log1p") -> tuple[float, float]:
        if target_transformation in {"raw_price_vnd", "identity", "raw_price"}:
            return max(float(prediction), 0.0), 1.0
        log_pred = prediction
        mode = policy.get("mode", "original_expm1")
        base_pred = float(np.expm1(log_pred))
        factor = 1.0
        if mode == "segment_smearing":
            factor = float(policy.get("segment_smearing_factor", 1.0))
        elif mode == "conditional_smearing":
            edges = policy.get("quantile_edges_log1p", [])
            bin_factors = policy.get("bin_factors", {})
            if len(edges) == 2:
                b_idx = int(np.digitize([log_pred], edges)[0])
                factor = float(bin_factors.get(str(b_idx), policy.get("segment_smearing_factor", 1.0)))
            else:
                factor = float(policy.get("segment_smearing_factor", 1.0))
        return base_pred * factor, factor

    @staticmethod
    def _layout_from_title(value: Any) -> str:
        title = str(value or "").lower()
        if re.search(r"3\s*(ngủ|pn)|3n1k", title):
            return "3n1k"
        if re.search(r"2\s*(ngủ|pn)|2n1k|2n2k", title):
            return "2n1k_or_2n2k"
        if re.search(r"1\s*(ngủ|pn)|1n1k|1k1n", title):
            return "1n1k"
        if re.search(r"studio|khép kín|khep kin", title):
            return "studio_enclosed"
        if re.search(r"gác|duplex", title):
            return "compact_loft"
        return "unknown"

    def _apply_additional_features(
        self,
        frame: pd.DataFrame,
        artifact: dict[str, Any],
        payload: dict[str, Any],
    ) -> pd.DataFrame:
        result = frame.copy()
        for feature in artifact.get("additional_numerical_features", []):
            prefix = "is_missing__"
            if not feature.startswith(prefix):
                raise RuntimeError(f"unsupported additional numeric feature: {feature}")
            source = feature[len(prefix):]
            result[feature] = result[source].isna().astype(float) if source in result else 1.0
        for feature in artifact.get("additional_categorical_features", []):
            if feature != "unit_layout_research":
                raise RuntimeError(f"unsupported additional categorical feature: {feature}")
            result[feature] = self._layout_from_title(payload.get("title"))
        return result

    def _explain_catboost(
        self,
        model: Any,
        X: pd.DataFrame,
        cat_cols: list[str],
        predicted_price: int,
        raw_row: dict[str, Any],
        target_transformation: str = "log1p",
    ) -> dict[str, Any] | None:
        try:
            from catboost import Pool

            pool = Pool(X, cat_features=cat_cols)
            shap_vals = model.get_feature_importance(data=pool, type="ShapValues")[0]
            raw_target = target_transformation in {"raw_price_vnd", "identity", "raw_price"}
            if raw_target:
                base_price = int(round(float(shap_vals[-1]) / 50_000) * 50_000)
            else:
                base_price = int(round(float(np.expm1(float(shap_vals[-1]))) / 50_000) * 50_000)
            factors = []
            for idx, fname in enumerate(X.columns):
                if idx >= len(shap_vals) - 1:
                    break
                val = float(shap_vals[idx])
                if raw_target:
                    impact_vnd = int(round(val / 50_000) * 50_000)
                    impact_pct = round(val / max(float(predicted_price), 1.0) * 100, 1)
                else:
                    impact_vnd = int(round(predicted_price * (1.0 - float(np.exp(-val))) / 50_000) * 50_000)
                    impact_pct = round((float(np.exp(val)) - 1.0) * 100, 1)
                direction = "increase" if impact_vnd > 0 else ("decrease" if impact_vnd < 0 else "neutral")
                factors.append({
                    "feature": fname,
                    "feature_name": fname,
                    "value_display": str(X.iloc[0][fname]),
                    "impact_pct": impact_pct,
                    "impact_vnd": impact_vnd,
                    "impact_vnd_display": f"+{impact_vnd:,} đ" if impact_vnd > 0 else f"{impact_vnd:,} đ",
                    "direction": direction,
                    "abs_val": abs(val),
                })
            factors.sort(key=lambda x: x["abs_val"], reverse=True)
            for rank, item in enumerate(factors, start=1):
                item["importance_rank"] = rank
                del item["abs_val"]
            positives = [f for f in factors if f["direction"] == "increase"][:3]
            negatives = [f for f in factors if f["direction"] == "decrease"][:3]
            return {
                "base_price_vnd": base_price,
                "base_price_display": f"{base_price:,} VNĐ",
                "top_positive_factors": positives,
                "top_negative_factors": negatives,
                "all_factors": factors[:12],
                "summary_text": (
                    f"Yếu tố tác động mạnh nhất: {factors[0]['feature_name']} ({factors[0]['impact_vnd_display']})."
                    if factors
                    else "Mức giá ước tính theo mặt bằng khu vực."
                ),
            }
        except Exception:
            return None

    def predict(self, payload: dict[str, Any]) -> dict[str, Any]:
        room_type = payload["room_type"]
        seg_cfg = self.manifest.get("segments", {}).get(room_type)
        if seg_cfg is None:
            raise SegmentNotReadyError(room_type, f"Loại bất động sản '{room_type}' không được hỗ trợ trong V6.", "UNSUPPORTED")

        status = seg_cfg.get("status", "NOT_READY")
        if status not in self.READY_STATUSES:
            raise SegmentNotReadyError(
                room_type,
                seg_cfg.get("reason", f"Phân khúc '{room_type}' tạm thời chưa khả dụng trong V6."),
                status,
            )

        if room_type in self.segment_errors:
            raise RuntimeError(f"V6 model for '{room_type}' failed to load: {self.segment_errors[room_type]}")
        if room_type not in self.loaded_segments:
            raise RuntimeError(f"V6 model for '{room_type}' is not loaded.")

        bundle = self.loaded_segments[room_type]
        artifact = bundle["artifact"]
        builder: V6FeatureBuilderV31 = bundle["builder"]
        cat_cols: list[str] = bundle["cat_cols"]
        num_cols: list[str] = bundle["num_cols"]

        raw_df = self._build_raw_row(payload)
        batch = builder.transform(raw_df)
        batch.frame = self._apply_additional_features(batch.frame, artifact, payload)
        X = batch.frame[cat_cols + num_cols].copy()
        for col in cat_cols:
            X[col] = X[col].fillna("unknown").astype(str)
        for col in num_cols:
            X[col] = pd.to_numeric(X[col], errors="coerce")

        model = artifact["model"]
        model_prediction = float(model.predict(X)[0])
        raw_pred, smearing_factor = self._apply_retransformation(
            model_prediction,
            artifact["retransformation_policy"],
            str(artifact.get("target_transformation", "log1p")),
        )

        predicted_price = int(round(raw_pred / 50_000) * 50_000)
        predicted_price = max(500_000, min(predicted_price, 80_000_000))
        low = int(round(predicted_price * 0.90 / 50_000) * 50_000)
        high = int(round(predicted_price * 1.10 / 50_000) * 50_000)

        limitations: list[str] = []
        tail_thresh = seg_cfg.get("tail_warning_threshold_vnd")
        if tail_thresh and predicted_price >= int(tail_thresh) * 0.75:
            limitations.append(seg_cfg.get("tail_warning_message", "Phân khúc giá cao có thể bị ước tính thấp hơn thực tế."))

        explanation = None
        if artifact["algorithm"] == "CatBoost":
            explanation = self._explain_catboost(
                model,
                X,
                cat_cols,
                predicted_price,
                raw_df.iloc[0].to_dict(),
                str(artifact.get("target_transformation", "log1p")),
            )

        missing_numeric = [col for col in num_cols if pd.isna(X.iloc[0][col])]
        ward_verified_val = str(batch.frame.iloc[0].get("ward_verified", "unknown"))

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
                "warning": "Khoảng giá tham khảo ±10% mang tính gợi ý, chưa hiệu chỉnh xác suất bao phủ.",
            },
            "limitations": limitations,
            "input_quality": {
                "district_source": "user_provided",
                "ward_verified": ward_verified_val,
                "ward_source": "structured" if ward_verified_val != "unknown" else "unknown",
                "missing_numeric_preserved_as_nan": missing_numeric,
                "note": "V6 preserves missing numeric inputs as NaN without fabricating defaults.",
            },
            "model_info": {
                "model_type": f"v6_{seg_cfg['profile_id']}_{artifact['algorithm'].lower()}",
                "model_name": f"Smart PropTech V6 ({artifact['algorithm']} - {seg_cfg['config_id']})",
                "model_version": "v6",
                "readiness": status,
                "algorithm": artifact["algorithm"],
                "config_id": seg_cfg["config_id"],
                "feature_schema_version": self.manifest.get("contract_version", "v6_foundation_3"),
                "builder_lifecycle_version": self.manifest.get("builder_lifecycle_version", "v6_builder_v3_1"),
                "feature_fingerprint": artifact["feature_fingerprint"],
                "retransformation_mode": artifact["retransformation_policy"]["mode"],
                "smearing_factor_applied": round(smearing_factor, 4),
                "fallback_used": False,
                "fallback_reason": None,
            },
            "explanation": explanation,
        }
