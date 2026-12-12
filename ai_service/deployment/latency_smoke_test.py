import json
import statistics
import time
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:8011"
PAYLOAD = json.dumps({
    "district": "Cầu Giấy",
    "area_m2": 25,
    "room_type": "Phòng trọ",
    "title": "Phòng có điều hòa và wifi",
    "description": "Có máy giặt",
}, ensure_ascii=False).encode("utf-8")

def call():
    req = urllib.request.Request(
        BASE + "/predict-price",
        data=PAYLOAD,
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    start = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            body = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code}: {detail}") from exc
    return (time.perf_counter() - start) * 1000, response.status, body

samples = []
for _ in range(10):
    elapsed, status, body = call()
    if status != 200 or not body.get("success"):
        raise SystemExit("prediction failed")
    samples.append(elapsed)
print(json.dumps({
    "requests": len(samples),
    "status_codes": [200],
    "min_ms": round(min(samples), 2),
    "median_ms": round(statistics.median(samples), 2),
    "mean_ms": round(statistics.mean(samples), 2),
    "max_ms": round(max(samples), 2),
    "tier": body.get("model_info", {}).get("tier"),
}, ensure_ascii=False, indent=2))
