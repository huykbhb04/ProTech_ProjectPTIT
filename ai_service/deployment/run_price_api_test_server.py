import argparse
import importlib.util
import os
from pathlib import Path

import uvicorn


parser = argparse.ArgumentParser()
parser.add_argument("--port", type=int, default=8012)
parser.add_argument("--disable-ml-new", action="store_true")
args = parser.parse_args()
os.environ["PRICE_API_ADMIN_TOKEN"] = "local-test-token"
os.environ["ML_NEW_CATBOOST_ENABLED"] = "0" if args.disable_ml_new else "1"

runtime_dir = Path(__file__).resolve().parents[1] / "runtime" / "price_api"
os.chdir(runtime_dir)
spec = importlib.util.spec_from_file_location("price_api", runtime_dir / "price_api.py")
if spec is None or spec.loader is None:
    raise RuntimeError(f"Cannot load {runtime_dir / 'price_api.py'}")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
uvicorn.run(module.app, host="127.0.0.1", port=args.port, log_level="warning")
