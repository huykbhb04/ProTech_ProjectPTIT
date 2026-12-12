"""Centralized path definitions for ai_service, independent of current working directory."""
from pathlib import Path

AI_SERVICE_DIR = Path(__file__).resolve().parents[2]
ML_DIR = AI_SERVICE_DIR / "ml"
API_DIR = AI_SERVICE_DIR / "api"
CRAWLER_DIR = AI_SERVICE_DIR / "crawler"
TESTS_DIR = AI_SERVICE_DIR / "tests"

DATA_DIR = AI_SERVICE_DIR / "data"
DATA_RAW_DIR = DATA_DIR / "raw"
DATA_PROCESSED_DIR = DATA_DIR / "processed"
DATA_QUARANTINE_DIR = DATA_DIR / "quarantine"
DATA_REPORTS_DIR = DATA_DIR / "reports"

MODELS_DIR = AI_SERVICE_DIR / "models"
MODELS_PRODUCTION_DIR = MODELS_DIR / "production"
MODELS_FALLBACK_DIR = MODELS_DIR / "fallback"
MODELS_CANDIDATES_DIR = MODELS_DIR / "candidates"
MODELS_ARCHIVE_DIR = MODELS_DIR / "archive"
MODELS_METADATA_DIR = MODELS_DIR / "metadata"

# Legacy alias for scripts expecting DATA_DIR / MODEL_DIR
MODEL_DIR = MODELS_DIR
