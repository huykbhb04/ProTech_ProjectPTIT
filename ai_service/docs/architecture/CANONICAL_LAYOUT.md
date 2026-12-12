# Canonical ai_service layout

**Effective date:** 2026-12-12

```text
ai_service/
├── app/
│   ├── price_api/
│   │   ├── app.py
│   │   ├── __init__.py
│   │   └── ml_new_inference/
│   ├── general_ai/
│   │   ├── main.py
│   │   └── __init__.py
│   ├── shared/
│   │   ├── geo_constants.py
│   │   └── __init__.py
│   └── artifacts/
│       └── v6_fallback/
│           └── bundle/
│               ├── inference/
│               └── __init__.py
├── artifacts/
│   ├── ml_new_catboost/
│   │   └── models/<segment>/{model.cbm,metadata.json}
│   └── v6_fallback/
│       └── bundle/{models,metadata,inference}
├── research/
│   ├── ml_new/
│   │   └── project/
│   │       ├── source/excel
│   │       ├── extracted_v6
│   │       ├── datasets
│   │       ├── models
│   │       ├── reports
│   │       └── tabpfn_experiment
│   └── v6/
│       └── archive/release_evidence
├── compatibility/
│   ├── api/price_api.py
│   └── ml/config/geo_constants.py
├── data/raw/raw_crawled_v5.csv
├── deployment/
├── docs/architecture/
├── start_price_api.bat
└── start_general_ai.bat
```

## Runtime path rules

- Canonical price entrypoint: `app.price_api.app:app`.
- ML-new artifacts: `artifacts/ml_new_catboost/models`.
- V6 artifact bundle: `artifacts/v6_fallback/bundle/models`.
- V6 inference package is mirrored under `app/artifacts/v6_fallback/bundle/inference` so the application imports canonical code while model bytes remain under `artifacts/`.
- `ML_NEW_MODEL_DIR` and `V6_MODEL_DIR` override the defaults.
- `compatibility/` contains transitional wrappers only; new callers should import from `app`.

## Verification

- Direct ML-new load: all four segments ready.
- Direct V6 load: all four segments ready.
- Canonical HTTP `/health`: 200 healthy.
- Canonical HTTP `/model-status`: 200 success.
- Canonical HTTP `/predict-price`: 200, ML-new active.
- V6 promotion hashes remain valid after migration.
- No source Excel, built dataset, model artifact, or archive was deleted.
