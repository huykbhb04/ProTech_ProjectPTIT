import json
import urllib.request

BASE = "http://127.0.0.1:8011"
PAYLOAD = {
    "district": "Cầu Giấy",
    "ward": "Dịch Vọng",
    "area_m2": 25,
    "room_type": "Phòng trọ",
    "title": "Phòng có điều hòa và wifi",
    "description": "Có máy giặt, không có tủ lạnh",
}


def request(method, path, body=None):
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        BASE + path,
        data=data,
        method=method,
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as response:
        return response.status, json.loads(response.read().decode("utf-8"))


health_status, health = request("GET", "/health")
model_status_code, model_status = request("GET", "/model-status")
predict_status, prediction = request("POST", "/predict-price", PAYLOAD)
print(json.dumps({
    "health_http_status": health_status,
    "health": {
        "status": health.get("status"),
        "model_type": health.get("model_type"),
        "primary_tier": health.get("primary_tier"),
        "ml_new_candidate_status": health.get("ml_new_candidate_status"),
        "v6_candidate_status": health.get("v6_candidate_status"),
    },
    "model_status_http_status": model_status_code,
    "model_status_success": model_status.get("success"),
    "prediction_http_status": predict_status,
    "prediction": {
        "success": prediction.get("success"),
        "price": prediction.get("predicted_price_vnd"),
        "tier": prediction.get("model_info", {}).get("tier"),
        "evidence": prediction.get("input_quality", {}).get("text_evidence_features"),
    },
}, ensure_ascii=False, indent=2))

if health_status != 200 or model_status_code != 200 or predict_status != 200:
    raise SystemExit(1)
if health.get("status") != "healthy":
    raise SystemExit("health is not healthy")
if health.get("primary_tier") != "ml_new_catboost":
    raise SystemExit("ML-new is not primary")
if health.get("v6_candidate_status") != "ready_fallback":
    raise SystemExit("V6 fallback is not ready")
if not prediction.get("success") or prediction.get("model_info", {}).get("tier") != "ml_new_catboost":
    raise SystemExit("prediction did not use ML-new")
