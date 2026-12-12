import argparse
import json
import os
import urllib.error
import urllib.request

parser = argparse.ArgumentParser()
parser.add_argument("--port", type=int, default=8012)
args = parser.parse_args()
BASE = f"http://127.0.0.1:{args.port}"
TOKEN = os.environ.get("PRICE_API_ADMIN_TOKEN")
if not TOKEN:
    print(json.dumps({"status": "skipped", "reason": "PRICE_API_ADMIN_TOKEN is not set"}))
    raise SystemExit(0)

request = urllib.request.Request(
    BASE + "/reload-model",
    data=b"{}",
    method="POST",
    headers={"Content-Type": "application/json", "X-Admin-Token": TOKEN},
)
try:
    with urllib.request.urlopen(request, timeout=60) as response:
        print(json.dumps({"status": response.status, "body": json.loads(response.read().decode("utf-8"))}, ensure_ascii=False, indent=2))
except urllib.error.HTTPError as exc:
    print(json.dumps({"status": exc.code, "body": exc.read().decode("utf-8", errors="replace")}, ensure_ascii=False, indent=2))
    raise SystemExit(1)
