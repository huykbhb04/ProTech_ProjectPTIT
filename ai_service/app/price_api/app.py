"""
FastAPI Service: Gợi ý giá thuê phòng trọ bằng Machine Learning.
Chạy tại port 8001.

Endpoints:
  - GET  /health          : Trạng thái service và model
  - GET  /valid-options   : Danh mục quận, loại phòng, nội thất hợp lệ
  - POST /predict-price   : Gợi ý giá thuê phòng (JSON -> VNĐ/tháng)
"""

import os
import sys
import hashlib
import json
import pandas as pd
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator
from typing import Optional, Any

# Đảm bảo in unicode trên terminal Windows
if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

# -------------------------------------------------------------------
# Khởi tạo FastAPI App
# -------------------------------------------------------------------
app = FastAPI(
    title="Smart PropTech - Price Suggestion ML Service",
    description="""
    ## ⚠️ Tuyên bố kỹ thuật
    Mô hình được huấn luyện trên **dữ liệu thực tế thu thập từ phongtro123.com** (~1,186 tin đăng Hà Nội).
    Giá trả về chỉ mang tính **tham khảo hỗ trợ ra quyết định**, người đăng tin
    toàn quyền quyết định mức giá cho thuê thực tế.
    """,
    version="1.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# -------------------------------------------------------------------
# Load model khi khởi động
# -------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))
APP_ROOT = Path(__file__).resolve().parents[2]
FALLBACK_V6_DIR = APP_ROOT / "artifacts" / "v6_fallback" / "bundle" / "models"
V6_DIR = Path(os.environ.get("V6_MODEL_DIR", str(FALLBACK_V6_DIR))).resolve()
V6_PROMOTION_RECORD = V6_DIR / "V6_PROMOTION_RECORD.json"
ML_NEW_MODEL_DIR = Path(
    os.environ.get(
        "ML_NEW_MODEL_DIR",
        str(APP_ROOT / "artifacts" / "ml_new_catboost" / "models"),
    )
).resolve()
ML_NEW_CATBOOST_ENABLED = os.environ.get("ML_NEW_CATBOOST_ENABLED", "1").strip().lower() not in {
    "0", "false", "no", "off"
}

price_model = None
v6_runtime = None
ml_new_runtime = None
MODEL_TYPE = "unknown"
ACTIVE_MODEL_NAME = "Unknown"
FALLBACK_USED = False
FALLBACK_REASON = None
PRIMARY_MODEL_TIER = "unknown"
ML_NEW_LOAD_ERROR = None
V6_LOAD_ERROR = None


def _verify_v6_artifacts():
    if not V6_PROMOTION_RECORD.is_file():
        raise RuntimeError("V6 promotion record is missing")
    record = json.loads(V6_PROMOTION_RECORD.read_text(encoding="utf-8"))
    manifest_path = V6_DIR / "v6_manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for segment, config in manifest.get("segments", {}).items():
        if config.get("status") not in {"READY", "READY_WITH_TAIL_LIMITATION"}:
            continue
        promoted = record.get("segments", {}).get(segment)
        artifact_path = (V6_DIR / config["artifact"]).resolve()
        try:
            project_relative_artifact = artifact_path.relative_to(BASE_DIR).as_posix()
        except ValueError:
            project_relative_artifact = config["artifact"]
        accepted_record_paths = {
            config["artifact"],
            project_relative_artifact,
            f"models/v6_production/{config['artifact']}",
            f"fallback_v6/models/{config['artifact']}",
            f"artifacts/v6_fallback/bundle/models/{config['artifact']}",
        }
        if not promoted or promoted.get("artifact") not in accepted_record_paths:
            raise RuntimeError(f"V6 artifact is not in the promotion record: {segment}")
        if artifact_path.parent != V6_DIR or not artifact_path.is_file():
            raise RuntimeError(f"V6 artifact path is invalid: {segment}")
        expected = promoted.get("artifact_sha256")
        actual = hashlib.sha256(artifact_path.read_bytes()).hexdigest()
        if not expected or actual != expected:
            raise RuntimeError(f"V6 artifact hash mismatch: {segment}")


def load_ml_new_runtime():
    """Load the ML-new candidate tier independently of the V6 runtime."""
    global ml_new_runtime, ML_NEW_LOAD_ERROR
    ml_new_runtime = None
    ML_NEW_LOAD_ERROR = None
    if not ML_NEW_CATBOOST_ENABLED:
        ML_NEW_LOAD_ERROR = "disabled_by_ML_NEW_CATBOOST_ENABLED"
        return
    try:
        from app.price_api.ml_new_inference import MLNewCatBoostRuntime

        runtime = MLNewCatBoostRuntime(ML_NEW_MODEL_DIR)
        runtime.load()
        if not runtime.ready:
            raise RuntimeError(f"ML-new runtime not ready: {runtime.errors}")
        ml_new_runtime = runtime
        print(
            "[PriceAPI] ✅ ML-new CatBoost candidate loaded: "
            f"enabled={list(runtime.models.keys())}"
        )
    except Exception as exc:
        ML_NEW_LOAD_ERROR = f"ml_new_load_failed: {type(exc).__name__}: {exc}"
        print(f"[PriceAPI] ⚠️ ML-new CatBoost candidate unavailable: {exc}")


def load_price_model(force_fallback: bool = False):
    """Load ML-new CatBoost as the candidate tier and V6 as fallback."""
    global price_model, v6_runtime, MODEL_TYPE, ACTIVE_MODEL_NAME
    global FALLBACK_USED, FALLBACK_REASON, PRIMARY_MODEL_TIER
    global V6_LOAD_ERROR

    price_model = None
    v6_runtime = None
    MODEL_TYPE = "unknown"
    ACTIVE_MODEL_NAME = "Unknown"
    FALLBACK_USED = False
    FALLBACK_REASON = None
    PRIMARY_MODEL_TIER = "unknown"
    V6_LOAD_ERROR = None
    load_ml_new_runtime()

    try:
        from app.artifacts.v6_fallback.bundle.inference.v6_runtime import V6InferenceRuntime

        _verify_v6_artifacts()
        runtime = V6InferenceRuntime(V6_DIR)
        runtime.load()
        if not runtime.ready:
            raise RuntimeError(
                f"V6 runtime not ready: {runtime.segment_errors or 'no segments loaded'}"
            )
        v6_runtime = runtime
        if ml_new_runtime is not None and not force_fallback:
            MODEL_TYPE = "ml_new_catboost_with_v6_fallback"
            ACTIVE_MODEL_NAME = "Smart PropTech ML-new CatBoost (V6 fallback ready)"
            PRIMARY_MODEL_TIER = "ml_new_catboost"
            price_model = ml_new_runtime
            print("[PriceAPI] ✅ ML-new CatBoost selected; V6 fallback is ready")
        else:
            price_model = runtime
            MODEL_TYPE = "v6_unified"
            ACTIVE_MODEL_NAME = "Smart PropTech V6 Fallback Runtime"
            PRIMARY_MODEL_TIER = "v6_unified"
            print(
                "[PriceAPI] ✅ V6 Unified Runtime loaded: "
                f"enabled={list(runtime.loaded_segments.keys())}"
            )
    except Exception as exc:
        V6_LOAD_ERROR = f"v6_load_failed: {type(exc).__name__}: {exc}"
        if ml_new_runtime is not None and not force_fallback:
            price_model = ml_new_runtime
            MODEL_TYPE = "ml_new_catboost_no_v6"
            ACTIVE_MODEL_NAME = "Smart PropTech ML-new CatBoost (V6 unavailable)"
            PRIMARY_MODEL_TIER = "ml_new_catboost"
            FALLBACK_USED = True
            FALLBACK_REASON = V6_LOAD_ERROR
            print(f"[PriceAPI] ⚠️ V6 fallback unavailable; ML-new remains active: {exc}")
        else:
            MODEL_TYPE = "v6_load_failed"
            ACTIVE_MODEL_NAME = "V6 Load Failed"
            PRIMARY_MODEL_TIER = "unavailable"
            FALLBACK_REASON = V6_LOAD_ERROR
            print(f"[PriceAPI] ❌ V6 runtime load failed: {exc}")


load_price_model()

# -------------------------------------------------------------------
# 4 loại phòng được hỗ trợ (đồng bộ với dataset huấn luyện)
# -------------------------------------------------------------------
VALID_DISTRICTS = [
    "Cầu Giấy", "Đống Đa", "Thanh Xuân", "Nam Từ Liêm",
    "Bắc Từ Liêm", "Hoàng Mai", "Hai Bà Trưng", "Ba Đình",
    "Tây Hồ", "Hoàn Kiếm", "Hà Đông", "Long Biên",
    "Thanh Trì", "Hoài Đức", "Gia Lâm", "Đông Anh",
]
# 4 loại phòng chính thức
VALID_ROOM_TYPES = ["Phòng trọ", "Nhà nguyên căn", "Căn hộ chung cư", "Căn hộ mini"]
VALID_FURNITURE  = ["Không nội thất", "Nội thất cơ bản", "Nội thất đầy đủ"]

# -------------------------------------------------------------------
# Pydantic Schemas
# -------------------------------------------------------------------
class PricePredictRequest(BaseModel):
    district: str = Field(
        ...,
        description="Quận/Huyện (Hà Nội)",
        examples=["Cầu Giấy"]
    )
    area_m2: float = Field(
        ...,
        gt=5, lt=200,
        description="Diện tích phòng (m²), phải từ 5 đến 200",
        examples=[25.0]
    )
    room_type: str = Field(
        ...,
        description="Loại phòng",
        examples=["Chung cư mini"]
    )
    furniture_level: Optional[str] = Field(
        None,
        description="Mức độ nội thất",
        examples=["Nội thất đầy đủ"]
    )
    max_occupants: Optional[int] = Field(
        None,
        ge=1, le=10,
        description="Số người ở tối đa (1-10)",
        examples=[2]
    )
    has_ac: Optional[int] = Field(
        None,
        ge=0, le=1,
        description="Có điều hoà không (0=Không, 1=Có)",
        examples=[1]
    )
    has_water_heater: Optional[int] = Field(
        None,
        ge=0, le=1,
        description="Có bình nóng lạnh không (0=Không, 1=Có)",
        examples=[1]
    )
    has_parking: Optional[int] = Field(
        None,
        ge=0, le=1,
        description="Có chỗ để xe không (0=Không, 1=Có)",
        examples=[1]
    )
    has_wifi: Optional[int] = Field(
        None,
        ge=0, le=1,
        description="Có internet/wifi không (0=Không, 1=Có)",
        examples=[1]
    )
    floor: Optional[int] = Field(
        None,
        ge=1, le=50,
        description="Tầng số mấy (1-50)",
        examples=[3]
    )
    # Các trường mở rộng đồng bộ với hệ thống đăng tin (Optional để tương thích ngược)
    bedrooms: Optional[int] = Field(None, ge=0, le=20, description="Số phòng ngủ")
    bathrooms: Optional[int] = Field(None, ge=0, le=10, description="Số phòng tắm/WC")
    has_elevator: Optional[int] = Field(None, ge=0, le=1, description="Có thang máy không")
    has_balcony: Optional[int] = Field(None, ge=0, le=1, description="Có ban công không")
    has_private_bathroom: Optional[int] = Field(None, ge=0, le=1, description="WC riêng khép kín")
    ward: Optional[str] = Field(None, description="Phường/Xã")
    total_floors: Optional[int] = Field(None, ge=1, le=100, description="Tổng số tầng của tòa nhà")
    has_fingerprint: Optional[int] = Field(None, ge=0, le=1, description="Có khóa vân tay / thẻ từ")
    has_loft: Optional[int] = Field(None, ge=0, le=1, description="Có gác xép / gác lửng")
    free_hours: Optional[int] = Field(None, ge=0, le=1, description="Giờ giấc tự do / không chung chủ")
    has_washing_machine: Optional[int] = Field(None, ge=0, le=1, description="Có máy giặt")
    has_fridge: Optional[int] = Field(None, ge=0, le=1, description="Có tủ lạnh")
    has_security: Optional[int] = Field(None, ge=0, le=1, description="Có bảo vệ/an ninh")
    has_private_kitchen: Optional[int] = Field(None, ge=0, le=1, description="Có bếp riêng")
    has_pccc: Optional[int] = Field(None, ge=0, le=1, description="Có bằng chứng PCCC")
    has_wardrobe: Optional[int] = Field(None, ge=0, le=1, description="Có tủ quần áo")
    has_induction_stove: Optional[int] = Field(None, ge=0, le=1, description="Có bếp từ")
    has_hood: Optional[int] = Field(None, ge=0, le=1, description="Có máy hút mùi")
    unit_layout_type_research: Optional[str] = Field(None, description="Kiểu bố trí nghiên cứu của căn hộ mini")
    alley_type: Optional[str] = Field(None, description="Loại ngõ/đường (mat_pho, ngo_o_to, ngo_xe_may, unknown)")
    title: Optional[str] = Field("", description="Tiêu đề tin đăng (dùng cho trích xuất ngữ nghĩa & CatBoost text_features)")
    description: Optional[str] = Field("", description="Mô tả tin đăng (tự động suy luận tiện ích & phân khúc)")

    @field_validator("has_ac", "has_water_heater", "has_parking", "has_wifi", "has_elevator", "has_balcony", "has_private_bathroom", "has_fingerprint", "has_loft", "free_hours", "has_washing_machine", "has_fridge", "has_security", "has_private_kitchen", "has_pccc", "has_wardrobe", "has_induction_stove", "has_hood", mode="before")
    @classmethod
    def coerce_binary(cls, v: Any) -> Any:
        if v is None:
            return None
        if isinstance(v, bool):
            return 1 if v else 0
        if isinstance(v, str):
            clean = v.strip().lower()
            if clean in ("1", "true", "yes", "co", "có"):
                return 1
            if clean in ("0", "false", "no", "khong", "không"):
                return 0
        try:
            val = int(v)
            if val in (0, 1):
                return val
        except Exception:
            pass
        return 1 if v else 0

    @field_validator("district")
    @classmethod
    def validate_district(cls, v: str) -> str:
        if not v or not str(v).strip():
            raise ValueError("district là bắt buộc; không được tự động gán quận mặc định")
        raw = str(v).strip()
        folded = raw.lower().replace("quận ", "").replace("huyện ", "").replace("q.", "").strip()
        for d in VALID_DISTRICTS:
            if folded == d.lower() or folded == d.lower().replace("đ", "d"):
                return d
        raise ValueError(f"district không hợp lệ: {raw}. Hãy chọn một quận trong valid-options")

    @field_validator("room_type")
    @classmethod
    def validate_room_type(cls, v: str) -> str:
        if not v:
            return "Phòng trọ"
        mapping = {
            # Phòng trọ
            "phòng trọ": "Phòng trọ",
            "phong tro": "Phòng trọ",
            "room": "Phòng trọ",
            # Nhà nguyên căn
            "nhà nguyên căn": "Nhà nguyên căn",
            "nha nguyen can": "Nhà nguyên căn",
            "house": "Nhà nguyên căn",
            "nhà riêng": "Nhà nguyên căn",
            # Căn hộ chung cư
            "căn hộ chung cư": "Căn hộ chung cư",
            "can ho chung cu": "Căn hộ chung cư",
            "chung cư": "Căn hộ chung cư",
            "apartment": "Căn hộ chung cư",
            "căn hộ": "Căn hộ chung cư",
            # Căn hộ mini
            "căn hộ mini": "Căn hộ mini",
            "can ho mini": "Căn hộ mini",
            "chung cư mini": "Căn hộ mini",
            "chung cu mini": "Căn hộ mini",
            "ccmn": "Căn hộ mini",
            "mini apartment": "Căn hộ mini",
            "mini": "Căn hộ mini",
            # Ánh xạ cũ -> 4 loại mới (backward compat)
            "căn hộ dịch vụ": "Căn hộ mini",   # Gần nhất về profile
            "can ho dich vu": "Căn hộ mini",
            "chdv": "Căn hộ mini",
            "serviced": "Căn hộ mini",
            "homestay": "Phòng trọ",             # Ánh xạ về Phòng trọ
        }
        normalized = mapping.get(str(v).lower().strip())
        if normalized:
            return normalized
        for rt in VALID_ROOM_TYPES:
            if rt.lower() == str(v).lower().strip():
                return rt
        raise ValueError(f"room_type không hợp lệ: {v}. Chỉ hỗ trợ: {VALID_ROOM_TYPES}")

    @field_validator("furniture_level")
    @classmethod
    def validate_furniture(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not str(v).strip():
            return None
        mapping = {
            "đầy đủ": "Nội thất đầy đủ",
            "day du": "Nội thất đầy đủ",
            "full": "Nội thất đầy đủ",
            "nội thất đầy đủ": "Nội thất đầy đủ",
            "noi that day du": "Nội thất đầy đủ",
            "cơ bản": "Nội thất cơ bản",
            "co ban": "Nội thất cơ bản",
            "nội thất cơ bản": "Nội thất cơ bản",
            "noi that co ban": "Nội thất cơ bản",
            "trống": "Không nội thất",
            "trong": "Không nội thất",
            "không nội thất": "Không nội thất",
            "khong noi that": "Không nội thất",
            "không đồ": "Không nội thất",
            "khong do": "Không nội thất",
        }
        normalized = mapping.get(str(v).lower().strip())
        if normalized:
            return normalized
        for f in VALID_FURNITURE:
            if f.lower() in str(v).lower():
                return f
        return "Nội thất cơ bản"

    model_config = {
        "json_schema_extra": {
            "example": {
                "district": "Cầu Giấy",
                "area_m2": 28.0,
                "room_type": "Chung cư mini",
                "furniture_level": "Nội thất đầy đủ",
                "max_occupants": 2,
                "has_ac": 1,
                "has_water_heater": 1,
                "has_parking": 1,
                "has_wifi": 1,
                "floor": 3
            }
        }
    }


class FactorImpact(BaseModel):
    feature: str
    feature_name: str
    value_display: str
    impact_pct: float
    impact_vnd: int
    impact_vnd_display: str
    direction: str  # "increase" | "decrease" | "neutral"
    importance_rank: int


class XAIExplanation(BaseModel):
    base_price_vnd: int
    base_price_display: str
    top_positive_factors: list[FactorImpact]
    top_negative_factors: list[FactorImpact]
    all_factors: list[FactorImpact]
    summary_text: str


class PricePredictResponse(BaseModel):
    success: bool
    predicted_price_vnd: int
    price_display: str
    price_range: dict
    disclaimer: str
    valid_options: dict
    input_quality: dict = Field(default_factory=dict)
    model_info: dict = Field(default_factory=dict)
    explanation: Optional[XAIExplanation] = None


# -------------------------------------------------------------------
# Endpoints
# -------------------------------------------------------------------
@app.get("/", tags=["Info"])
def root():
    return {
        "service": "Smart PropTech - Price Suggestion ML Service",
        "status": "running",
        "model_loaded": price_model is not None,
        "primary_tier": PRIMARY_MODEL_TIER,
        "docs": "/docs",
        "port": 8001
    }


def _active_model_files():
    if MODEL_TYPE.startswith("ml_new_catboost") and ml_new_runtime is not None:
        return [
            str(ML_NEW_MODEL_DIR / segment / "model.cbm")
            for segment in ml_new_runtime.models
        ]
    if MODEL_TYPE == "v6_unified" and v6_runtime is not None:
        return [
            str(V6_DIR / segment["artifact"])
            for segment in v6_runtime.manifest.get("segments", {}).values()
            if segment.get("artifact")
        ]
    return []


def _active_runtime_for_request():
    if MODEL_TYPE.startswith("ml_new_catboost") and ml_new_runtime is not None:
        return ml_new_runtime
    if MODEL_TYPE == "v6_unified" and v6_runtime is not None:
        return v6_runtime
    return None


@app.get("/health", tags=["Health"])
@app.get("/api/health", tags=["Health"], include_in_schema=False)
def health_check():
    """Kiểm tra trạng thái service và model."""
    paths = _active_model_files()
    v6_info = v6_runtime.status_summary() if v6_runtime is not None else None
    ml_new_info = ml_new_runtime.status_summary() if ml_new_runtime is not None else None
    is_ml_new = MODEL_TYPE.startswith("ml_new_catboost")
    is_v6 = MODEL_TYPE == "v6_unified"
    return {
        "status": "healthy" if price_model is not None and not FALLBACK_USED else "degraded" if price_model is not None else "unhealthy",
        "model_loaded": price_model is not None,
        "model_name": ACTIVE_MODEL_NAME,
        "model_type": MODEL_TYPE,
        "primary_tier": PRIMARY_MODEL_TIER,
        "model_paths": paths,
        "model_path": paths[0] if paths else None,
        "model_version": "ml_new_catboost_20261212" if is_ml_new else "v6" if is_v6 else MODEL_TYPE,
        "v6_candidate_status": "ready_fallback" if v6_info and v6_info.get("ready") else "load_failed",
        "ml_new_candidate_status": "active" if is_ml_new else "ready_candidate" if ml_new_info and ml_new_info.get("ready") else ML_NEW_LOAD_ERROR or "disabled",
        "feature_schema_version": "ml_new_metadata" if is_ml_new else "v6_foundation_3",
        "enabled_segments": ml_new_info["enabled_segments"] if is_ml_new and ml_new_info else v6_info["enabled_segments"] if v6_info else VALID_ROOM_TYPES,
        "not_ready_segments": ml_new_info["not_ready_segments"] if is_ml_new and ml_new_info else v6_info["not_ready_segments"] if v6_info else [],
        "fallback_used": FALLBACK_USED,
        "fallback_reason": FALLBACK_REASON,
        "v6_load_error": V6_LOAD_ERROR,
        "ml_new_load_error": ML_NEW_LOAD_ERROR,
        "input_policy": "ML-new explicit values/text evidence with missing numeric NaN; V6 remains fallback" if is_ml_new else "v6 preserves missing numeric inputs as NaN and verifies wards" if is_v6 else "unknown",
        "valid_districts": VALID_DISTRICTS,
        "valid_room_types": VALID_ROOM_TYPES,
        "valid_furniture": VALID_FURNITURE,
    }


@app.get("/model-status", tags=["Health"])
@app.get("/api/model-status", tags=["Health"], include_in_schema=False)
def model_status():
    """Trả về trạng thái chi tiết của tier đang active và fallback."""
    if MODEL_TYPE.startswith("ml_new_catboost") and ml_new_runtime is not None:
        return {
            "success": True,
            "tier": PRIMARY_MODEL_TIER,
            "active": ml_new_runtime.status_summary(),
            "v6_fallback": v6_runtime.status_summary() if v6_runtime is not None else {
                "ready": False,
                "error": V6_LOAD_ERROR,
            },
            "ml_new_load_error": ML_NEW_LOAD_ERROR,
            "fallback_used": FALLBACK_USED,
            "fallback_reason": FALLBACK_REASON,
        }
    if MODEL_TYPE == "v6_unified" and v6_runtime is not None:
        return {
            "success": True,
            "tier": PRIMARY_MODEL_TIER,
            **v6_runtime.status_summary(),
            "ml_new_candidate": ml_new_runtime.status_summary() if ml_new_runtime is not None else None,
        }
    return {
        "success": price_model is not None,
        "tier": PRIMARY_MODEL_TIER,
        "version": MODEL_TYPE,
        "ready": price_model is not None,
        "ml_new_load_error": ML_NEW_LOAD_ERROR,
        "v6_load_error": V6_LOAD_ERROR,
        "fallback_used": FALLBACK_USED,
        "fallback_reason": FALLBACK_REASON,
    }


@app.get("/valid-options", tags=["Info"])
@app.get("/api/valid-options", tags=["Info"], include_in_schema=False)
def get_valid_options():
    """Trả về các giá trị danh mục hợp lệ"""
    return {
        "districts": VALID_DISTRICTS,
        "room_types": VALID_ROOM_TYPES,
        "furniture_levels": VALID_FURNITURE,
    }


@app.get("/valid-districts", tags=["Info"])
@app.get("/api/valid-districts", tags=["Info"], include_in_schema=False)
def get_valid_districts():
    """Trả về danh sách quận huyện hỗ trợ"""
    return {"districts": VALID_DISTRICTS}


@app.get("/feature-schema", tags=["Info"])
@app.get("/api/feature-schema", tags=["Info"], include_in_schema=False)
def get_feature_schema():
    """Trả về feature schema chuẩn phiên bản 2.0"""
    schema_file = BASE_DIR / "models" / "feature_schema.json"
    if schema_file.exists():
        import json
        with open(schema_file, encoding="utf-8") as f:
            return json.load(f)
    return {
        "schema_version": "2.0",
        "features": {
            "categorical": ["property_type", "district", "furniture_level"],
            "numerical": ["area_m2", "floor", "has_ac", "has_water_heater", "has_parking", "has_wifi"],
            "extended": ["bedrooms", "bathrooms", "has_elevator", "has_balcony", "has_private_bathroom", "ward", "total_floors"]
        }
    }


@app.post("/reload-model", tags=["Admin"])
def reload_model_endpoint(x_admin_token: Optional[str] = Header(None)):
    token = os.environ.get("PRICE_API_ADMIN_TOKEN")
    if not token or not x_admin_token or not __import__("hmac").compare_digest(x_admin_token, token):
        raise HTTPException(status_code=403, detail="Admin token required")
    previous = (
        price_model, v6_runtime, ml_new_runtime, MODEL_TYPE, ACTIVE_MODEL_NAME,
        FALLBACK_USED, FALLBACK_REASON, PRIMARY_MODEL_TIER,
        ML_NEW_LOAD_ERROR, V6_LOAD_ERROR,
    )
    load_price_model()
    if price_model is None:
        global_vars = globals()
        names = (
            "price_model", "v6_runtime", "ml_new_runtime", "MODEL_TYPE", "ACTIVE_MODEL_NAME",
            "FALLBACK_USED", "FALLBACK_REASON", "PRIMARY_MODEL_TIER",
            "ML_NEW_LOAD_ERROR", "V6_LOAD_ERROR",
        )
        for name, value in zip(names, previous):
            global_vars[name] = value
        raise HTTPException(status_code=503, detail="Model reload failed; previous model remains active")
    return {
        "success": True,
        "status": "reloaded",
        "model_paths": _active_model_files(),
    }


@app.post("/predict-price", response_model=PricePredictResponse, tags=["Prediction"])
@app.post("/predict-price/", response_model=PricePredictResponse, include_in_schema=False)
@app.post("/api/predict-price", response_model=PricePredictResponse, tags=["Prediction"])
@app.post("/api/predict-price/", response_model=PricePredictResponse, include_in_schema=False)
@app.post("/predict_price", response_model=PricePredictResponse, include_in_schema=False)
async def predict_price(request: PricePredictRequest):
    global FALLBACK_USED, FALLBACK_REASON, MODEL_TYPE
    """
    Gợi ý giá thuê phòng dựa trên 10 đặc trưng đầu vào.

    Mô hình CatBoost huấn luyện trên ~1,186 tin đăng thực tế từ phongtro123.com (Hà Nội).
    Giá trả về mang tính tham khảo; người dùng tự quyết định giá đăng tin.
    """
    if price_model is None:
        load_price_model()
        if price_model is None:
            raise HTTPException(
                status_code=503,
                detail=f"Mô hình Machine Learning chưa sẵn sàng ({FALLBACK_REASON or MODEL_TYPE})."
            )

    try:
        # -------------------------------------------------------------
        # ML-NEW CATBOOST PRIMARY TIER
        # -------------------------------------------------------------
        if MODEL_TYPE.startswith("ml_new_catboost") and ml_new_runtime is not None:
            try:
                ml_new_out = ml_new_runtime.predict(request.model_dump())
                pred_vnd = ml_new_out["predicted_price_vnd"]
                return PricePredictResponse(
                    success=True,
                    predicted_price_vnd=pred_vnd,
                    price_display=f"{pred_vnd:,} VNĐ/tháng",
                    price_range=ml_new_out["price_range"],
                    disclaimer=(
                        "Giá gợi ý được ước tính bởi mô hình Smart PropTech ML-new CatBoost "
                        "trên dữ liệu nghiên cứu sạch; kết quả chỉ mang tính tham khảo."
                    ),
                    valid_options={
                        "districts": VALID_DISTRICTS,
                        "room_types": VALID_ROOM_TYPES,
                        "furniture_levels": VALID_FURNITURE,
                    },
                    input_quality=ml_new_out["input_quality"],
                    model_info=ml_new_out["model_info"],
                    explanation=None,
                )
            except Exception as ml_new_exc:
                FALLBACK_USED = True
                FALLBACK_REASON = f"ml_new_inference_failed: {type(ml_new_exc).__name__}: {ml_new_exc}"
                print(f"[PriceAPI] ⚠️ ML-new inference failed; using V6 fallback: {ml_new_exc}")
                if v6_runtime is None:
                    raise HTTPException(status_code=503, detail=FALLBACK_REASON)
                MODEL_TYPE = "v6_unified"

        # -------------------------------------------------------------
        # V6 UNIFIED INFERENCE RUNTIME
        # -------------------------------------------------------------
        if MODEL_TYPE == "v6_unified" and v6_runtime is not None:
            from app.artifacts.v6_fallback.bundle.inference.v6_runtime import SegmentNotReadyError

            try:
                v6_out = v6_runtime.predict(request.model_dump())
            except SegmentNotReadyError as snr:
                return JSONResponse(
                    status_code=503,
                    content={
                        "success": False,
                        "available": False,
                        "error_code": "SEGMENT_NOT_READY",
                        "readiness": snr.status,
                        "segment": snr.segment,
                        "message": snr.reason,
                        "model_info": {
                            "model_version": "v6",
                            "readiness": snr.status,
                            "segment": snr.segment,
                        },
                    },
                )

            pred_vnd = v6_out["predicted_price_vnd"]
            limitations = v6_out.get("limitations") or []
            limitation_note = (" " + " ".join(limitations)) if limitations else ""
            return PricePredictResponse(
                success=True,
                predicted_price_vnd=pred_vnd,
                price_display=f"{pred_vnd:,} VNĐ/tháng",
                price_range=v6_out["price_range"],
                disclaimer=(
                    "Giá gợi ý được ước tính bởi mô hình Smart PropTech V6 "
                    "(fallback runtime); kết quả chỉ mang tính tham khảo."
                    + limitation_note
                ),
                valid_options={
                    "districts": VALID_DISTRICTS,
                    "room_types": VALID_ROOM_TYPES,
                    "furniture_levels": VALID_FURNITURE,
                },
                input_quality=v6_out["input_quality"],
                model_info={
                    **v6_out["model_info"],
                    "tier": "v6_unified",
                    "fallback_used": FALLBACK_USED,
                    "fallback_reason": FALLBACK_REASON,
                    "limitations": limitations,
                },
                explanation=v6_out.get("explanation"),
            )

        # Legacy branches below are retained temporarily for compatibility review.
        expected_features = None
        if isinstance(price_model, dict) and "features" in price_model:
            expected_features = price_model["features"]

        ward_val = request.ward.strip() if (request.ward and str(request.ward).strip()) else "Chưa rõ"
        has_ward_flag = 1 if ward_val != "Chưa rõ" else 0
        has_total_floors_flag = 1 if request.total_floors is not None else 0
        legacy_floor = request.floor if request.floor is not None else 2
        legacy_furn = request.furniture_level or "Nội thất cơ bản"
        legacy_ac = request.has_ac if request.has_ac is not None else 0
        legacy_wh = request.has_water_heater if request.has_water_heater is not None else 0
        legacy_park = request.has_parking if request.has_parking is not None else 0
        legacy_wifi = request.has_wifi if request.has_wifi is not None else 0

        full_feature_map = {
            "property_type": request.room_type,
            "district": request.district,
            "ward": ward_val,
            "furniture_level": legacy_furn,
            "area_m2": request.area_m2,
            "floor": legacy_floor,
            "bedrooms": request.bedrooms if request.bedrooms is not None else 1,
            "bathrooms": request.bathrooms if request.bathrooms is not None else 1,
            "total_floors": request.total_floors if request.total_floors is not None else max(legacy_floor, 1),
            "has_ac": legacy_ac,
            "has_water_heater": legacy_wh,
            "has_parking": legacy_park,
            "has_wifi": legacy_wifi,
            "has_elevator": request.has_elevator if request.has_elevator is not None else 0,
            "has_balcony": request.has_balcony if request.has_balcony is not None else 0,
            "has_private_bathroom": request.has_private_bathroom if request.has_private_bathroom is not None else 1,
            "has_ward": has_ward_flag,
            "has_total_floors": has_total_floors_flag,
        }

        # Dự đoán theo loại model (V5.5 / V5.4)
        import re as _re
        import unicodedata as _ud
        import numpy as _np

        def _norm_ward(w_raw: str, d_raw: str) -> str:
            if not w_raw or w_raw == "Chưa rõ":
                return f"Trung tâm {d_raw}"
            w = _ud.normalize("NFC", str(w_raw)).strip()
            for o, n in [("oà", "òa"), ("oá", "óa"), ("oả", "ỏa"), ("oã", "õa"), ("oạ", "ọa"), ("uỳ", "ùy"), ("uý", "úy")]:
                w = w.replace(o, n)
            w = w.replace("Hòan", "Hoàn").replace("hòan", "hoàn").replace("Hòang", "Hoàng").replace("hòang", "hoàng")
            w = _re.sub(r"^(?:phường|xã|thị\s*trấn|p\.|x\.)\s*", "", w, flags=_re.IGNORECASE).strip()
            w = _re.sub(r"^trung\s*tâm\s*", "", w, flags=_re.IGNORECASE).strip()
            if not w or w.lower() == str(d_raw).strip().lower():
                return f"Trung tâm {d_raw}"
            return w.title()

        active_bundle = price_model
        if MODEL_TYPE in ("catboost_v5_5_split", "catboost_v5_4_split", "catboost_v5_3_split") and v5_3_models:
            active_bundle = v5_3_models.get(request.room_type, v5_3_models["Phòng trọ"])
            expected_features = active_bundle["features"]
            cb_model = active_bundle["model"]

            raw_text_combined = f"{request.title or ''} {request.description or ''}".strip()
            raw_text_lower = raw_text_combined.lower()
            ward_clean = _norm_ward(ward_val, request.district)

            # Tự động suy luận alley_type chuẩn V5.3 (ngo_xe_may, ngo_o_to, mat_pho, ngo_ba_gac, unknown)
            alley_raw = str(request.alley_type or "unknown").strip()
            alley_alias = {
                "Ngõ xe máy": "ngo_xe_may", "ngo_xe_may": "ngo_xe_may",
                "Ngõ ba gác": "ngo_ba_gac", "ngo_ba_gac": "ngo_ba_gac",
                "Ngõ ô tô": "ngo_o_to", "ngo_o_to": "ngo_o_to",
                "Mặt phố": "mat_pho", "mat_pho": "mat_pho",
            }
            if alley_raw in alley_alias:
                alley_val = alley_alias[alley_raw]
            elif _re.search(r"mặt\s*phố|mặt\s*đường\s*lớn|mặt\s*tiền", raw_text_lower):
                alley_val = "mat_pho"
            elif _re.search(r"ô\s*tô|oto|xe\s*hơi", raw_text_lower):
                alley_val = "ngo_o_to"
            elif _re.search(r"ba\s*gác|ngõ\s*rộng", raw_text_lower):
                alley_val = "ngo_ba_gac"
            elif _re.search(r"ngõ\s*xe\s*máy|ngách|hẻm", raw_text_lower):
                alley_val = "ngo_xe_may"
            else:
                alley_val = "unknown"

            def _auto_flag(explicit_val, pattern):
                if explicit_val is not None:
                    return int(explicit_val)
                return 1 if _re.search(pattern, raw_text_lower) else 0

            has_fingerprint = _auto_flag(request.has_fingerprint, r"vân\s*tay|thẻ\s*từ")
            has_loft = _auto_flag(request.has_loft, r"gác\s*xép|gác\s*lửng|gác\s*đúc|mezzanine")
            free_hours = _auto_flag(request.free_hours, r"giờ\s*giấc\s*tự\s*do|tự\s*do|không\s*chung\s*chủ|24/24")
            has_washing = _auto_flag(request.has_washing_machine, r"máy\s*giặt")
            has_fridge = _auto_flag(request.has_fridge, r"tủ\s*lạnh")

            beds = float(request.bedrooms) if request.bedrooms is not None and request.bedrooms >= 1 else (
                1.0 if request.room_type in ("Phòng trọ", "Căn hộ mini") else float(max(1, min(6, round(request.area_m2 / 28.0))))
            )
            baths = float(request.bathrooms) if request.bathrooms is not None and request.bathrooms >= 1 else (
                1.0 if request.room_type in ("Phòng trọ", "Căn hộ mini") else float(max(1, min(4, round(beds * 0.8))))
            )
            has_real_floors = 1 if request.total_floors is not None else 0
            t_floors = float(request.total_floors) if request.total_floors is not None else float(
                max(request.floor, 20 if request.room_type == "Căn hộ chung cư" else (4 if request.room_type == "Nhà nguyên căn" else 5))
            )

            v5_amenities = [
                full_feature_map["has_ac"], full_feature_map["has_water_heater"],
                full_feature_map["has_parking"], full_feature_map["has_wifi"],
                full_feature_map["has_elevator"], full_feature_map["has_balcony"],
                full_feature_map["has_private_bathroom"], has_fingerprint,
                has_loft, free_hours, has_washing, has_fridge,
            ]
            amenity_score = sum(int(x) for x in v5_amenities)
            essential_amenities = int(full_feature_map["has_ac"]) + int(full_feature_map["has_water_heater"]) + has_fridge + has_washing
            building_amenities = int(full_feature_map["has_elevator"]) + has_fingerprint + free_hours
            furn_num = {"Không nội thất": 0, "Nội thất cơ bản": 1, "Nội thất đầy đủ": 2}.get(request.furniture_level, 1)

            gmean_log = float(active_bundle.get("global_mean_log", 15.2))
            gmean_ppm = float(active_bundle.get("global_mean_ppm", 11.8))
            k_dist = f"{request.room_type}||{request.district}"
            k_ward = f"{request.room_type}||{request.district}||{ward_clean}"
            te_dist = float(active_bundle["te_dist_map"].get(k_dist, gmean_log))
            te_ward = float(active_bundle["te_ward_map"].get(k_ward, te_dist))
            oof_ppm_dist = float(active_bundle["ppm_dist_map"].get(k_dist, gmean_ppm))
            oof_ppm_ward = float(active_bundle["ppm_ward_map"].get(k_ward, oof_ppm_dist))

            if _re.search(r"vinhomes\s*(?:metropolis|skylake|green\s*bay|symphony|riverside|west\s*point|d'\s*capitale)|masteri|ciputra|starlake|keangnam|lotte|mandarin|indochina|sunshine|skypark|the\s*zeis|park\s*hill", raw_text_lower):
                project_tier = "luxury"
            elif _re.search(r"times\s*city|royal\s*city|imperia|goldmark|eco\s*green|season\s*avenue|mulberry|ocean\s*park|smart\s*city|an\s*bình|ngoại\s*giao\s*đoàn|mipec|discovery|việt\s*đức\s*complex|vinhomes", raw_text_lower):
                project_tier = "mid_high"
            elif _re.search(r"hh\s*linh\s*đàm|kim\s*văn\s*kim\s*lũ|đại\s*thanh|xa\s*la|thanh\s*hà|gelexia|hateco|hud3|eco\s*dream", raw_text_lower):
                project_tier = "budget"
            elif _re.search(r"tập\s*thể|\bktt\b|khu\s*tập\s*thể|tái\s*định\s*cư", raw_text_lower):
                project_tier = "old_collective"
            else:
                project_tier = "standard"

            from app.shared.geo_constants import DISTRICT_COORDS as _DISTRICT_COORDS, WARD_COORDS as _WARD_COORDS, UNI_CLUSTERS as _UNI_CLUSTERS
            _lat, _lon = _WARD_COORDS.get(
                f"{request.district}||{ward_clean}",
                _DISTRICT_COORDS.get(request.district, (21.0285, 105.8542)),
            )
            _km_center = float(_np.sqrt(((_lat - 21.0285) * 111.0) ** 2 + ((_lon - 105.8542) * 103.6) ** 2))
            _km_cg = float(_np.sqrt(((_lat - 21.0362) * 111.0) ** 2 + ((_lon - 105.7906) * 103.6) ** 2))
            _uni_dists = {}
            for _uname, (_ulat, _ulon) in _UNI_CLUSTERS.items():
                _uni_dists[_uname] = float(_np.sqrt(((_lat - _ulat) * 111.0) ** 2 + ((_lon - _ulon) * 103.6) ** 2))
            _km_nearest_uni = min(_uni_dists.values())

            input_data = {
                "dist_lat": _lat,
                "dist_lon": _lon,
                "km_to_center": _km_center,
                "km_to_caugiay": _km_cg,
                "km_to_nearest_uni": _km_nearest_uni,
                "km_to_bk_ktqd": _uni_dists["bk_ktqd"],
                "km_to_dhqg_sp": _uni_dists["dhqg_sp"],
                "km_to_ptit_hadong": _uni_dists["ptit_hadong"],
                "property_type": request.room_type,
                "district": request.district,
                "ward": ward_clean,
                "furniture_level": request.furniture_level,
                "alley_type": alley_val,
                "project_tier": project_tier,
                "dist_x_furn": f"{request.district}||{request.furniture_level}",
                "area_m2": float(request.area_m2),
                "floor": float(request.floor),
                "bedrooms": beds,
                "bathrooms": baths,
                "total_floors": t_floors,
                "has_real_floors": has_real_floors,
                "total_usable_area": float(request.area_m2) * max(t_floors, 1.0) if has_real_floors == 1 else float(request.area_m2) * 3.0,
                "has_ac": int(full_feature_map["has_ac"]),
                "has_water_heater": int(full_feature_map["has_water_heater"]),
                "has_parking": int(full_feature_map["has_parking"]),
                "has_wifi": int(full_feature_map["has_wifi"]),
                "has_elevator": int(full_feature_map["has_elevator"]),
                "has_balcony": int(full_feature_map["has_balcony"]),
                "has_private_bathroom": int(full_feature_map["has_private_bathroom"]),
                "has_fingerprint": has_fingerprint,
                "has_loft": has_loft,
                "free_hours": free_hours,
                "has_washing_machine": has_washing,
                "has_fridge": has_fridge,
                "is_business_front": 1 if _re.search(r"mặt\s*phố|mặt\s*tiền|kinh\s*doanh|văn\s*phòng|\bvp\b|spa|showroom", raw_text_lower) else 0,
                "is_cap4": 1 if _re.search(r"cấp\s*4", raw_text_lower) else 0,
                "is_villa": 1 if _re.search(r"biệt\s*thự|liền\s*kề|shophouse", raw_text_lower) else 0,
                "amenity_score": float(amenity_score),
                "area_per_bedroom": float(request.area_m2) / max(beds, 1.0),
                "floor_ratio": float(request.floor) / max(t_floors, 1.0),
                "log_area": float(_np.log1p(request.area_m2)),
                "te_type_district": te_dist,
                "te_type_dist_ward": te_ward,
                "oof_ppm_dist": oof_ppm_dist,
                "oof_ppm_ward": oof_ppm_ward,
                "prior_price_dist": float(_np.exp(oof_ppm_dist)) * float(request.area_m2),
                "prior_price_ward": float(_np.exp(oof_ppm_ward)) * float(request.area_m2),
                "essential_amenities": essential_amenities,
                "building_amenities": building_amenities,
                "furn_num": furn_num,
                "furn_x_essential": furn_num * essential_amenities,
            }
            input_df = pd.DataFrame([input_data])[expected_features]
            X_transformed = input_df
            from catboost import Pool as _Pool
            pred_pool = _Pool(
                X_transformed,
                cat_features=active_bundle.get("cat_features", []),
            )
            raw_pred_log = float(cb_model.predict(pred_pool)[0])
            raw_pred = float(_np.expm1(raw_pred_log))
            request_fallback_used = FALLBACK_USED
            request_fallback_reason = FALLBACK_REASON
            request_model_type = MODEL_TYPE
            request_model_name = ACTIVE_MODEL_NAME
            if MODEL_TYPE == "catboost_v5_5_split" and active_bundle.get("tabpfn_model") is not None:
                try:
                    _tab_log = float(active_bundle["tabpfn_model"].predict(X_transformed)[0])
                    _tab_pred = float(_np.expm1(_tab_log))
                    _w_cb, _w_tab = active_bundle.get("blend_weights", (0.5, 0.5))
                    raw_pred = _w_cb * raw_pred + _w_tab * _tab_pred
                except Exception as _te:
                    request_fallback_used = True
                    request_fallback_reason = f"tabpfn_runtime_fallback: {type(_te).__name__}: {_te}"
                    FALLBACK_USED = True
                    FALLBACK_REASON = request_fallback_reason
                    print(f"[PriceAPI] ⚠️ TabPFN runtime failed ({_te}), falling back to V5.4...")
                    try:
                        if not v5_4_fallback_models and all(p.exists() for p in [V5_4_ROOM_PATH, V5_4_CCMN_PATH, V5_4_HOUSE_PATH, V5_4_APT_PATH]):
                            v5_4_fallback_models = _load_v5_4_bundles()
                        if v5_4_fallback_models:
                            fb_bundle = v5_4_fallback_models.get(request.room_type, v5_4_fallback_models["Phòng trọ"])
                            fb_feats = fb_bundle["features"]
                            fb_df = pd.DataFrame([input_data])[fb_feats]
                            fb_pool = _Pool(fb_df, cat_features=fb_bundle.get("cat_features", []))
                            raw_pred = float(_np.expm1(float(fb_bundle["model"].predict(fb_pool)[0])))
                            active_bundle = fb_bundle
                            cb_model = fb_bundle["model"]
                            X_transformed = fb_df
                            expected_features = fb_feats
                            request_model_type = "catboost_v5_4_split"
                            request_model_name = "CatBoost v5.4 Geo Specialized (Runtime Fallback)"
                    except Exception as _fbe:
                        print(f"[PriceAPI] ⚠️ V5.4 runtime fallback failed ({_fbe}), using V5.5 CatBoost-only.")
                        request_model_type = "catboost_v5_5_catboost_only"
        elif MODEL_TYPE == "catboost_v5_split" and v5_split_models:
            group_key = "g1" if request.room_type in ("Phòng trọ", "Căn hộ mini") else "g2"
            active_bundle = v5_split_models[group_key]
            expected_features = active_bundle["features"]
            cb_model = active_bundle["model"]

            raw_text_combined = f"{request.title or ''} {request.description or ''}".strip()
            raw_text_lower = raw_text_combined.lower()
            ward_clean = _norm_ward(ward_val, request.district)

            # Tự động suy luận alley_type từ tiêu đề/mô tả nếu người dùng không chọn
            alley_val = request.alley_type or "unknown"
            if alley_val in ("", "unknown", "Chưa rõ", None):
                if _re.search(r"mặt\s*phố|mặt\s*đường\s*lớn|mặt\s*tiền", raw_text_lower):
                    alley_val = "Mặt phố"
                elif _re.search(r"ô\s*tô|oto|xe\s*hơi", raw_text_lower):
                    alley_val = "Ngõ ô tô"
                elif _re.search(r"ba\s*gác|ngõ\s*rộng", raw_text_lower):
                    alley_val = "Ngõ ba gác"
                elif _re.search(r"ngõ\s*xe\s*máy|ngách|hẻm", raw_text_lower):
                    alley_val = "Ngõ xe máy"
                else:
                    alley_val = "unknown"

            # Tự động suy luận các tiện ích V5 nếu frontend chưa gửi tường minh
            def _auto_flag(explicit_val, pattern):
                if explicit_val is not None:
                    return int(explicit_val)
                return 1 if _re.search(pattern, raw_text_lower) else 0

            has_fingerprint = _auto_flag(request.has_fingerprint, r"vân\s*tay|thẻ\s*từ")
            has_loft = _auto_flag(request.has_loft, r"gác\s*xép|gác\s*lửng|gác\s*đúc|mezzanine")
            free_hours = _auto_flag(request.free_hours, r"giờ\s*giấc\s*tự\s*do|tự\s*do|không\s*chung\s*chủ|24/24")
            has_washing = _auto_flag(request.has_washing_machine, r"máy\s*giặt")
            has_fridge = _auto_flag(request.has_fridge, r"tủ\s*lạnh")

            beds = float(request.bedrooms) if request.bedrooms is not None and request.bedrooms >= 1 else (
                1.0 if request.room_type in ("Phòng trọ", "Căn hộ mini") else float(max(1, min(6, round(request.area_m2 / 28.0))))
            )
            baths = float(request.bathrooms) if request.bathrooms is not None and request.bathrooms >= 1 else (
                1.0 if request.room_type in ("Phòng trọ", "Căn hộ mini") else float(max(1, min(4, round(beds * 0.8))))
            )
            t_floors = float(request.total_floors) if request.total_floors is not None else float(
                max(request.floor, 20 if request.room_type == "Căn hộ chung cư" else (4 if request.room_type == "Nhà nguyên căn" else 5))
            )

            v5_amenities = [
                full_feature_map["has_ac"], full_feature_map["has_water_heater"],
                full_feature_map["has_parking"], full_feature_map["has_wifi"],
                full_feature_map["has_elevator"], full_feature_map["has_balcony"],
                full_feature_map["has_private_bathroom"], has_fingerprint,
                has_loft, free_hours, has_washing, has_fridge,
            ]
            amenity_score = sum(int(x) for x in v5_amenities)

            gmean = float(active_bundle.get("global_mean_log", 15.2))
            k_dist = f"{request.room_type}||{request.district}"
            k_ward = f"{request.room_type}||{request.district}||{ward_clean}"
            te_dist = float(active_bundle["te_dist_map"].get(k_dist, gmean))
            te_ward = float(active_bundle["te_ward_map"].get(k_ward, te_dist))

            raw_title_val = (request.title or "").strip() or (request.description or "").strip()[:120] or f"Cho thuê {request.room_type} {ward_clean} {request.district}"

            input_data = {
                "property_type": request.room_type,
                "district": request.district,
                "ward": ward_clean,
                "furniture_level": request.furniture_level,
                "alley_type": alley_val,
                "raw_title": raw_title_val,
                "area_m2": float(request.area_m2),
                "floor": float(request.floor),
                "bedrooms": beds,
                "bathrooms": baths,
                "total_floors": t_floors,
                "has_ac": int(full_feature_map["has_ac"]),
                "has_water_heater": int(full_feature_map["has_water_heater"]),
                "has_parking": int(full_feature_map["has_parking"]),
                "has_wifi": int(full_feature_map["has_wifi"]),
                "has_elevator": int(full_feature_map["has_elevator"]),
                "has_balcony": int(full_feature_map["has_balcony"]),
                "has_private_bathroom": int(full_feature_map["has_private_bathroom"]),
                "has_fingerprint": has_fingerprint,
                "has_loft": has_loft,
                "free_hours": free_hours,
                "has_washing_machine": has_washing,
                "has_fridge": has_fridge,
                "is_luxury_project": 1 if _re.search(r"vinhomes|times\s*city|royal\s*city|goldmark|keangnam|ciputra|starlake|mandarin|imperia|metropolis|park\s*hill|sunshine|ecospring|skypark|the\s*zeis|d'\s*capitale", raw_text_lower) else 0,
                "is_old_collective": 1 if _re.search(r"tập\s*thể|\bktt\b|khu\s*tập\s*thể|cũ\s*rẻ", raw_text_lower) else 0,
                "is_studio_duplex": 1 if _re.search(r"studio|duplex|1n1k|2n1k|gác\s*lửng\s*cao\s*cấp|penthouse", raw_text_lower) else 0,
                "is_business_front": 1 if _re.search(r"mặt\s*phố|mặt\s*tiền|kinh\s*doanh|văn\s*phòng|\bvp\b|spa|showroom|làm\s*văn\s*phòng", raw_text_lower) else 0,
                "is_new_building": 1 if _re.search(r"mới\s*xây|mới\s*100%|vừa\s*hoàn\s*thiện|xây\s*mới|bàn\s*giao\s*mới", raw_text_lower) else 0,
                "amenity_score": float(amenity_score),
                "area_per_bedroom": float(request.area_m2) / max(beds, 1.0),
                "floor_ratio": float(request.floor) / max(t_floors, 1.0),
                "te_type_district": te_dist,
                "te_type_dist_ward": te_ward,
            }
            input_df = pd.DataFrame([input_data])[expected_features]
            X_transformed = input_df
            from catboost import Pool as _Pool
            pred_pool = _Pool(
                X_transformed,
                cat_features=active_bundle.get("cat_features", ["property_type", "district", "ward", "furniture_level", "alley_type"]),
                text_features=active_bundle.get("text_features", ["raw_title"]),
            )
            raw_pred_log = float(cb_model.predict(pred_pool)[0])
            raw_pred = float(_np.expm1(raw_pred_log))
            request_fallback_used = FALLBACK_USED
            request_fallback_reason = FALLBACK_REASON
            request_model_type = MODEL_TYPE
            request_model_name = ACTIVE_MODEL_NAME
            if MODEL_TYPE == "catboost_v5_5_split" and active_bundle.get("tabpfn_model") is not None:
                try:
                    _tab_log = float(active_bundle["tabpfn_model"].predict(X_transformed)[0])
                    _tab_pred = float(_np.expm1(_tab_log))
                    _w_cb, _w_tab = active_bundle.get("blend_weights", (0.5, 0.5))
                    raw_pred = _w_cb * raw_pred + _w_tab * _tab_pred
                except Exception as _te:
                    request_fallback_used = True
                    request_fallback_reason = f"tabpfn_runtime_fallback: {type(_te).__name__}: {_te}"
                    FALLBACK_USED = True
                    FALLBACK_REASON = request_fallback_reason
                    print(f"[PriceAPI] ⚠️ TabPFN runtime failed ({_te}), falling back to V5.4...")
                    try:
                        if not v5_4_fallback_models and all(p.exists() for p in [V5_4_ROOM_PATH, V5_4_CCMN_PATH, V5_4_HOUSE_PATH, V5_4_APT_PATH]):
                            v5_4_fallback_models = _load_v5_4_bundles()
                        if v5_4_fallback_models:
                            fb_bundle = v5_4_fallback_models.get(request.room_type, v5_4_fallback_models["Phòng trọ"])
                            fb_feats = fb_bundle["features"]
                            fb_df = pd.DataFrame([input_data])[fb_feats]
                            fb_pool = _Pool(fb_df, cat_features=fb_bundle.get("cat_features", []))
                            raw_pred = float(_np.expm1(float(fb_bundle["model"].predict(fb_pool)[0])))
                            active_bundle = fb_bundle
                            cb_model = fb_bundle["model"]
                            X_transformed = fb_df
                            expected_features = fb_feats
                            request_model_type = "catboost_v5_4_split"
                            request_model_name = "CatBoost v5.4 Geo Specialized (Runtime Fallback)"
                    except Exception as _fbe:
                        print(f"[PriceAPI] ⚠️ V5.4 runtime fallback failed ({_fbe}), using V5.5 CatBoost-only.")
                        request_model_type = "catboost_v5_5_catboost_only"
        elif MODEL_TYPE == "catboost_v4" and isinstance(price_model, dict):
            # CatBoost v4: Feature Engineering + Target Encoding lookup
            amenity_score = sum(
                int(full_feature_map[c])
                for c in ["has_ac", "has_water_heater", "has_parking", "has_wifi", "has_elevator", "has_balcony", "has_private_bathroom"]
            )
            full_feature_map["amenity_score"] = amenity_score
            # Chuẩn bị raw_num_cols để imputer xử lý nếu có giá trị None
            raw_df = pd.DataFrame([{
                **full_feature_map,
                "bedrooms": request.bedrooms if request.bedrooms is not None else _np.nan,
                "total_floors": request.total_floors if request.total_floors is not None else _np.nan,
            }])
            raw_num_cols = price_model["raw_num_cols"]
            raw_df[raw_num_cols] = price_model["imputer"].transform(raw_df[raw_num_cols])

            beds = max(float(raw_df["bedrooms"].iloc[0]), 1.0)
            raw_df["area_per_bedroom"] = float(raw_df["area_m2"].iloc[0]) / beds
            denom = max(float(raw_df["total_floors"].iloc[0]), float(raw_df["floor"].iloc[0]), 1.0)
            raw_df["floor_ratio"] = float(raw_df["floor"].iloc[0]) / denom

            gmean = float(price_model.get("global_mean_log", 15.2))
            k_dist = f"{request.room_type}||{request.district}"
            k_ward = f"{request.room_type}||{request.district}||{ward_val}"
            raw_df["te_type_district"] = float(price_model["te_dist_map"].get(k_dist, gmean))
            raw_df["te_type_dist_ward"] = float(price_model["te_ward_map"].get(k_ward, raw_df["te_type_district"].iloc[0]))

            input_data = raw_df.iloc[0].to_dict()
            input_df = raw_df[expected_features]
            cb_model = price_model["model"]
            X_transformed = input_df
            raw_pred_log = float(cb_model.predict(X_transformed)[0])
            raw_pred = float(_np.expm1(raw_pred_log))
        elif MODEL_TYPE == "catboost_pipeline" or isinstance(price_model, dict):
            if expected_features:
                input_data = {f: full_feature_map.get(f, 0) for f in expected_features}
            else:
                input_data = full_feature_map
            input_df = pd.DataFrame([input_data])
            preprocessor = price_model["preprocessor"]
            cb_model = price_model["model"]
            X_transformed = preprocessor.transform(input_df)
            raw_pred_log = float(cb_model.predict(X_transformed)[0])
            raw_pred = float(_np.expm1(raw_pred_log))
        else:
            if expected_features:
                input_data = {f: full_feature_map.get(f, 0) for f in expected_features}
            else:
                input_data = {
                    "property_type": request.room_type,
                    "district": request.district,
                    "furniture_level": request.furniture_level,
                    "area_m2": request.area_m2,
                    "floor": request.floor,
                    "has_ac": request.has_ac,
                    "has_water_heater": request.has_water_heater,
                    "has_parking": request.has_parking,
                    "has_wifi": request.has_wifi,
                }
            input_df = pd.DataFrame([input_data])
            raw_pred_log = float(price_model.predict(input_df)[0])
            raw_pred = float(_np.expm1(raw_pred_log))

        # Làm tròn tới 50.000 VNĐ
        predicted_price = int(round(raw_pred / 50_000) * 50_000)
        predicted_price = max(500_000, min(predicted_price, 80_000_000))

        # Khoảng giá khuyến nghị ±10%
        low = int(round(predicted_price * 0.90 / 50_000) * 50_000)
        high = int(round(predicted_price * 1.10 / 50_000) * 50_000)

        # -------------------------------------------------------------
        # XAI: Giải thích đóng góp từng đặc trưng qua SHAP Values
        # -------------------------------------------------------------
        explanation = None
        if (MODEL_TYPE == "catboost_pipeline" or isinstance(price_model, dict)) and hasattr(cb_model, "get_feature_importance"):
            try:
                import numpy as _np
                from catboost import Pool
                if MODEL_TYPE in ("catboost_v5_5_split", "catboost_v5_4_split", "catboost_v5_3_split"):
                    pool = Pool(
                        X_transformed,
                        cat_features=active_bundle.get("cat_features", []),
                    )
                    feat_names = active_bundle.get("features", list(input_data.keys()))
                elif MODEL_TYPE == "catboost_v5_split":
                    pool = Pool(
                        X_transformed,
                        cat_features=active_bundle.get("cat_features", ["property_type", "district", "ward", "furniture_level", "alley_type"]),
                        text_features=active_bundle.get("text_features", ["raw_title"]),
                    )
                    feat_names = active_bundle.get("features", list(input_data.keys()))
                else:
                    cat_indices = price_model.get("cat_feature_indices", [0, 1, 2])
                    pool = Pool(X_transformed, cat_features=cat_indices)
                    feat_names = price_model.get("features", list(input_data.keys()))
                shap_vals = cb_model.get_feature_importance(data=pool, type="ShapValues")[0]

                base_val_log = float(shap_vals[-1])
                base_price_raw = float(_np.expm1(base_val_log))
                base_price = int(round(base_price_raw / 50_000) * 50_000)

                feature_labels = {
                    "property_type": ("Loại hình phòng", f"{request.room_type}"),
                    "district": ("Khu vực vị trí", f"Quận {request.district}"),
                    "ward": ("Phường / Xã", f"{input_data.get('ward', 'Chưa rõ')}"),
                    "furniture_level": ("Trang bị nội thất", f"{request.furniture_level}"),
                    "alley_type": ("Vị trí ngõ / đường", f"{input_data.get('alley_type', 'unknown')}"),
                    "raw_title": ("Ngữ nghĩa tiêu đề tin", f"{str(input_data.get('raw_title', ''))[:40]}"),
                    "area_m2": ("Diện tích sử dụng", f"{request.area_m2} m²"),
                    "floor": ("Vị trí tầng", f"Tầng {request.floor}"),
                    "bedrooms": ("Số phòng ngủ", f"{int(round(input_data.get('bedrooms', 1)))} phòng"),
                    "bathrooms": ("Số phòng vệ sinh", f"{int(round(input_data.get('bathrooms', 1)))} phòng"),
                    "has_ac": ("Điều hòa không khí", "Có" if input_data.get("has_ac") else "Không"),
                    "has_water_heater": ("Bình nóng lạnh", "Có" if input_data.get("has_water_heater") else "Không"),
                    "has_parking": ("Chỗ để xe", "Có" if input_data.get("has_parking") else "Không"),
                    "has_wifi": ("Internet / Wifi", "Có" if input_data.get("has_wifi") else "Không"),
                    "has_elevator": ("Thang máy", "Có" if input_data.get("has_elevator") else "Không"),
                    "has_balcony": ("Ban công / Lô gia", "Có" if input_data.get("has_balcony") else "Không"),
                    "has_private_bathroom": ("WC riêng khép kín", "Có" if input_data.get("has_private_bathroom") else "Không"),
                    "has_fingerprint": ("Khóa vân tay / Thẻ từ", "Có" if input_data.get("has_fingerprint") else "Không"),
                    "has_loft": ("Gác xép / Gác lửng", "Có" if input_data.get("has_loft") else "Không"),
                    "free_hours": ("Giờ giấc tự do", "Có" if input_data.get("free_hours") else "Không"),
                    "has_washing_machine": ("Máy giặt", "Có" if input_data.get("has_washing_machine") else "Không"),
                    "has_fridge": ("Tủ lạnh", "Có" if input_data.get("has_fridge") else "Không"),
                    "is_luxury_project": ("Dự án cao cấp", "Có" if input_data.get("is_luxury_project") else "Không"),
                    "is_old_collective": ("Khu tập thể cũ", "Có" if input_data.get("is_old_collective") else "Không"),
                    "is_studio_duplex": ("Thiết kế Studio / Duplex", "Có" if input_data.get("is_studio_duplex") else "Không"),
                    "is_business_front": ("Mặt tiền kinh doanh / VP", "Có" if input_data.get("is_business_front") else "Không"),
                    "is_new_building": ("Nhà / Phòng mới xây", "Có" if input_data.get("is_new_building") else "Không"),
                    "total_floors": ("Quy mô tòa nhà", f"{int(round(input_data.get('total_floors', 1)))} tầng"),
                    "has_ward": ("Thông tin phường/xã", "Có" if input_data.get("has_ward") else "Chưa rõ"),
                    "has_total_floors": ("Thông tin số tầng", "Có" if input_data.get("has_total_floors") else "Mặc định"),
                    "amenity_score": ("Tổng số tiện ích", f"{int(round(input_data.get('amenity_score', 0)))} tiện ích"),
                    "area_per_bedroom": ("Diện tích / phòng ngủ", f"{round(float(input_data.get('area_per_bedroom', request.area_m2)), 1)} m²"),
                    "floor_ratio": ("Tỷ lệ vị trí tầng", f"{round(float(input_data.get('floor_ratio', 0.5)) * 100)}%"),
                    "te_type_district": ("Mặt bằng giá quận", f"{request.district}"),
                    "te_type_dist_ward": ("Mặt bằng giá phường/xã", f"{input_data.get('ward', ward_val)}"),
                    "oof_ppm_dist": ("Đơn giá/m² trung bình quận", f"{request.district}"),
                    "oof_ppm_ward": ("Đơn giá/m² trung bình phường", f"{input_data.get('ward', ward_val)}"),
                    "prior_price_dist": ("Giá tham chiếu theo quận", f"{int(round(float(input_data.get('prior_price_dist', 0)) / 50_000) * 50_000):,} đ"),
                    "prior_price_ward": ("Giá tham chiếu theo phường", f"{int(round(float(input_data.get('prior_price_ward', 0)) / 50_000) * 50_000):,} đ"),
                    "log_area": ("Quy mô diện tích (log)", f"{request.area_m2} m²"),
                    "essential_amenities": ("Tiện nghi thiết yếu", f"{int(input_data.get('essential_amenities', 0))}/4 món"),
                    "building_amenities": ("Tiện ích tòa nhà", f"{int(input_data.get('building_amenities', 0))}/3 món"),
                    "furn_num": ("Mức độ nội thất (số)", f"{request.furniture_level}"),
                    "furn_x_essential": ("Tương tác nội thất × tiện nghi", f"Điểm {int(input_data.get('furn_x_essential', 0))}"),
                    "dist_x_furn": ("Quận × Nội thất", f"{request.district} ({request.furniture_level})"),
                    "total_usable_area": ("Tổng diện tích sử dụng", f"{round(float(input_data.get('total_usable_area', request.area_m2)), 1)} m²"),
                    "has_real_floors": ("Xác định số tầng thực tế", "Có" if input_data.get("has_real_floors") else "Ước lượng"),
                    "is_cap4": ("Nhà cấp 4", "Có" if input_data.get("is_cap4") else "Không"),
                    "is_villa": ("Biệt thự / Liền kề / Shophouse", "Có" if input_data.get("is_villa") else "Không"),
                    "project_tier": ("Phân khúc dự án", f"{input_data.get('project_tier', 'standard')}"),
                    "dist_lat": ("Vĩ độ khu vực", f"{round(float(input_data.get('dist_lat', 21.02)), 4)}"),
                    "dist_lon": ("Kinh độ khu vực", f"{round(float(input_data.get('dist_lon', 105.85)), 4)}"),
                    "km_to_center": ("Khoảng cách tới trung tâm", f"{round(float(input_data.get('km_to_center', 0)), 1)} km"),
                    "km_to_caugiay": ("Khoảng cách tới Cầu Giấy", f"{round(float(input_data.get('km_to_caugiay', 0)), 1)} km"),
                    "km_to_nearest_uni": ("Khoảng cách tới ĐH gần nhất", f"{round(float(input_data.get('km_to_nearest_uni', 0)), 1)} km"),
                    "km_to_bk_ktqd": ("Khoảng cách tới Bách-Kinh-Xây", f"{round(float(input_data.get('km_to_bk_ktqd', 0)), 1)} km"),
                    "km_to_dhqg_sp": ("Khoảng cách tới ĐHQG / Sư phạm", f"{round(float(input_data.get('km_to_dhqg_sp', 0)), 1)} km"),
                    "km_to_ptit_hadong": ("Khoảng cách tới PTIT / Hà Đông", f"{round(float(input_data.get('km_to_ptit_hadong', 0)), 1)} km"),
                }

                factors = []
                for idx, fname in enumerate(feat_names):
                    if idx >= len(shap_vals) - 1:
                        break
                    val = float(shap_vals[idx])
                    impact_vnd = int(round(predicted_price * (1.0 - float(_np.exp(-val))) / 50_000) * 50_000)
                    impact_pct = round((float(_np.exp(val)) - 1.0) * 100, 1)

                    if impact_vnd > 0:
                        direction = "increase"
                    elif impact_vnd < 0:
                        direction = "decrease"
                    else:
                        direction = "neutral"

                    label_info = feature_labels.get(fname, (fname, str(input_data.get(fname, ""))))
                    factors.append({
                        "feature": fname,
                        "feature_name": label_info[0],
                        "value_display": label_info[1],
                        "impact_pct": impact_pct,
                        "impact_vnd": impact_vnd,
                        "impact_vnd_display": f"+{impact_vnd:,} đ" if impact_vnd > 0 else f"{impact_vnd:,} đ",
                        "direction": direction,
                        "abs_val": abs(val)
                    })

                factors.sort(key=lambda x: x["abs_val"], reverse=True)
                for rank, f in enumerate(factors, start=1):
                    f["importance_rank"] = rank
                    del f["abs_val"]

                positives = [f for f in factors if f["direction"] == "increase"][:3]
                negatives = [f for f in factors if f["direction"] == "decrease"][:3]

                pos_texts = [f"{f['feature_name']} ({f['impact_vnd_display']})" for f in positives[:2]]
                summary = "Giá tăng nhờ " + ", ".join(pos_texts) if pos_texts else "Mức giá tương đối ổn định theo mặt bằng chung."
                if negatives:
                    summary += f", nhưng chịu ảnh hưởng giảm từ {negatives[0]['feature_name']} ({negatives[0]['impact_vnd_display']})."

                explanation = {
                    "base_price_vnd": base_price,
                    "base_price_display": f"{base_price:,} VNĐ",
                    "top_positive_factors": positives,
                    "top_negative_factors": negatives,
                    "all_factors": factors,
                    "summary_text": summary
                }
            except Exception as ex:
                print(f"[PriceAPI] Warning: XAI SHAP calculation failed: {ex}")
                explanation = None

        return PricePredictResponse(
            success=True,
            predicted_price_vnd=predicted_price,
            price_display=f"{predicted_price:,} VNĐ/tháng",
            price_range={
                "low": low,
                "high": high,
                "min_price": low,
                "max_price": high,
                "low_display": f"{low:,} VNĐ",
                "high_display": f"{high:,} VNĐ",
                "method": "fixed_10_percent_heuristic_not_calibrated",
                "calibrated": False,
                "coverage": None,
                "warning": "Prediction interval is a heuristic and has not been calibrated on an independent holdout.",
            },
            disclaimer=(
                "⚠️ Giá này được ước tính bởi mô hình ML (CatBoost + TabPFN Blend) huấn luyện trên "
                "~3,678 bản ghi thực tế từ phongtro123.com, bds123.vn, chotot.com và lozido.com (Hà Nội). "
                "Giá mang tính tham khảo; bạn hoàn toàn có quyền tự quyết định giá đăng tin."
            ),
            valid_options={
                "districts": VALID_DISTRICTS,
                "room_types": VALID_ROOM_TYPES,
                "furniture_levels": VALID_FURNITURE,
            },
            input_quality={
                "district_source": "user_provided",
                "ward_source": "user_provided" if has_ward_flag else "unknown",
                "legacy_imputed_features": [name for name in (
                    "bedrooms", "bathrooms", "total_floors", "has_elevator",
                    "has_balcony", "has_private_bathroom", "has_fingerprint",
                    "has_loft", "free_hours", "has_washing_machine", "has_fridge",
                ) if getattr(request, name) is None],
                "note": "Existing model still imputes optional fields; missing values are not observed negatives.",
            },
            model_info={
                "model_type": locals().get("request_model_type", MODEL_TYPE),
                "model_name": locals().get("request_model_name", ACTIVE_MODEL_NAME),
                "model_version": "v5.5" if locals().get("request_model_type", MODEL_TYPE) == "catboost_v5_5_split" else ("v5.4_fallback" if locals().get("request_model_type", MODEL_TYPE) == "catboost_v5_4_split" else locals().get("request_model_type", MODEL_TYPE)),
                "v6_candidate_status": "not_promoted",
                "feature_schema_version": "v5.5" if locals().get("request_model_type", MODEL_TYPE) == "catboost_v5_5_split" else "v5.4",
                "fallback_used": locals().get("request_fallback_used", FALLBACK_USED),
                "fallback_reason": locals().get("request_fallback_reason", FALLBACK_REASON),
            },
            explanation=explanation
        )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Lỗi khi dự đoán giá: {str(e)}"
        )


# -------------------------------------------------------------------
# Chạy trực tiếp
# -------------------------------------------------------------------
if __name__ == "__main__":
    import uvicorn
    print("=" * 60)
    print("🚀 Khởi động Price Suggestion ML Service")
    print("=" * 60)
    print("📌 Port  : 8001")
    print("📖 Docs  : http://localhost:8001/docs")
    print("❤️ Health: http://localhost:8001/health")
    print("=" * 60)
    uvicorn.run(
        app,
        host=os.environ.get("PRICE_API_HOST", "127.0.0.1"),
        port=int(os.environ.get("PRICE_API_PORT", "8001")),
        reload=False,
    )
