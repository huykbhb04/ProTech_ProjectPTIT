import os
from pathlib import Path
import uvicorn

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("ML_NEW_CATBOOST_ENABLED", "1")
os.environ.setdefault("PRICE_API_ADMIN_TOKEN", "local-test-token")
uvicorn.run("app.price_api.app:app", app_dir=str(ROOT), host="127.0.0.1", port=8015, log_level="warning")
