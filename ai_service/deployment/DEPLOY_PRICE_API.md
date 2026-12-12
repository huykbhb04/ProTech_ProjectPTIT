# ML-new CatBoost Price API deployment

## Runtime command

Run from the `ai_service` directory with the API runtime environment:

```powershell
$env:ML_NEW_CATBOOST_ENABLED = '1'
$env:ML_NEW_MODEL_DIR = 'D:\DA\ProTech_ProjectPTIT-hieu\ai_service\artifacts\ml_new_catboost\models'
$env:V6_MODEL_DIR = 'D:\DA\ProTech_ProjectPTIT-hieu\ai_service\artifacts\v6_fallback\bundle\models'
& 'D:\DA\ProTech_ProjectPTIT-hieu\ai_service\.venv\Scripts\python.exe' -m uvicorn app.price_api.app:app --host 0.0.0.0 --port 8001
```

For a release environment, create a separate virtual environment and install:

```powershell
python -m pip install -r deployment/requirements-price-runtime.txt
```

Do not install the TabPFN experiment requirements into the API environment.

## Readiness checks

```powershell
Invoke-RestMethod http://127.0.0.1:8001/health
Invoke-RestMethod http://127.0.0.1:8001/model-status
```

Expected startup state:

- `model_type`: `ml_new_catboost_with_v6_fallback`
- `primary_tier`: `ml_new_catboost`
- `ml_new_candidate_status`: `active`
- `v6_candidate_status`: `ready_fallback`
- all four ML-new segments enabled
- all four V6 segments ready

## Prediction smoke test

```powershell
$body = @{ district = 'Cầu Giấy'; area_m2 = 25; room_type = 'Phòng trọ'; title = 'Phòng có điều hòa và wifi'; description = 'Có máy giặt, không có tủ lạnh' } | ConvertTo-Json
Invoke-RestMethod -Uri http://127.0.0.1:8001/predict-price -Method Post -ContentType 'application/json' -Body $body
```

## Fallback controls

Disable ML-new without changing artifacts:

```powershell
$env:ML_NEW_CATBOOST_ENABLED = '0'
```

The service then loads V6 directly. If ML-new inference raises an error while V6 is ready, the individual request is served by V6 and response metadata includes `fallback_used: true` and `fallback_reason`.

## Reload

Set `PRICE_API_ADMIN_TOKEN` in the service environment and send it as `X-Admin-Token` to `POST /reload-model`. The endpoint keeps the previous loaded state if a reload fails.

## Verified live test results

The staged runtime was started on `127.0.0.1` and checked over real HTTP:

- `/health`: HTTP 200, `healthy`.
- `/model-status`: HTTP 200, success.
- `/predict-price`: HTTP 200, successful ML-new prediction.
- Active tier: `ml_new_catboost`.
- V6 status: `ready_fallback`.
- Ten-request latency probe: median **4.46 ms**, mean **5.97 ms**, max **15.42 ms** on the local machine.
- Authorized `/reload-model`: HTTP 200, reload succeeded.
- ML-new disabled mode on a separate test port: HTTP 200 health and prediction, direct `v6_unified` tier.

The first latency probe used ASCII transliterations that the strict district/room validators correctly rejected with HTTP 422; the probe was corrected to use canonical Vietnamese values and then passed. This is expected validation behavior, not a runtime defect.


- Run the service as a real process and execute HTTP health/model-status/prediction checks.
- Confirm the teammate's final frontend/backend payload mapping.
- Test a disabled/unavailable ML-new artifact path in an isolated release environment.
- Confirm process supervisor, log collection, CORS policy, and secret management.
- Record business acceptance before treating ML-new as the final production model.
