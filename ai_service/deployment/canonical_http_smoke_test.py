import json
import urllib.request

BASE = "http://127.0.0.1:8014"
PAYLOAD = {
    "district": "Cầu Giấy",
    "ward": "Dịch Vọng",
    "area_m2": 25,
    "room_type": "Phòng trọ",
    "title": "Phòng có điều hòa và wifi",
    "description": "Có máy giặt, không có tủ lạnh",
}


def call(method, path, body=None):
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(BASE + path, data=data, method=method, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.status, json.loads(response.read().decode("utf-8"))

health_code, health = call("GET", "/health")
status_code, status = call("GET", "/model-status")
predict_code, prediction = call("POST", "/predict-price", PAYLOAD)
print(json.dumps({
    "health_code": health_code,
    "status": health.get("status"),
    "model_type": health.get("model_type"),
    "primary_tier": health.get("primary_tier"),
    "ml_new": health.get("ml_new_candidate_status"),
    "v6": health.get("v6_candidate_status"),
    "model_status_code": status_code,
    "model_status_success": status.get("success"),
    "predict_code": predict_code,
    "predict_success": prediction.get("success"),
    "price": prediction.get("predicted_price_vnd"),
    "tier": prediction.get("model_info", {}).get("tier"),
}, ensure_ascii=False, indent=2))
if health.get("status") != "healthy" or health.get("primary_tier") != "ml_new_catboost" or health.get("v6_candidate_status") != "ready_fallback":
    raise SystemExit("canonical health state failed")
if not prediction.get("success") or prediction.get("model_info", {}).get("tier") != "ml_new_catboost":
    raise SystemExit("canonical prediction failed")
