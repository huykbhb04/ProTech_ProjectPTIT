"""Run the canonical price API for local deployment verification."""
from __future__ import annotations

import os
from pathlib import Path

import uvicorn

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("PRICE_API_ADMIN_TOKEN", "local-test-token")
os.environ.setdefault("ML_NEW_CATBOOST_ENABLED", "1")

uvicorn.run("app.price_api.app:app", app_dir=str(ROOT), host="127.0.0.1", port=8014, log_level="warning")
