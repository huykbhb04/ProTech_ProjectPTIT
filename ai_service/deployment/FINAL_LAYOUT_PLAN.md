# Final ai_service layout

```text
ai_service/
├── app/
│   ├── price_api/                  # Price API runtime source
│   │   ├── app.py                  # FastAPI app entrypoint
│   │   ├── schemas.py              # Request/response schemas
│   │   ├── settings.py             # Environment/path settings
│   │   ├── service.py               # Tier orchestration and fallback
│   │   ├── legacy_price.py         # Temporary legacy compatibility code
│   │   └── __init__.py
│   ├── general_ai/                 # OCR, amenity, matching runtime
│   │   ├── main.py
│   │   └── __init__.py
│   └── shared/                     # Shared runtime constants/utilities
│       ├── geo_constants.py
│       └── __init__.py
├── artifacts/
│   ├── ml_new_catboost/            # Promoted ML-new candidate artifacts
│   │   ├── room/
│   │   ├── mini_apartment/
│   │   ├── house/
│   │   └── apartment/
│   └── v6_fallback/                # V6 fallback package
│       ├── models/
│       ├── metadata/
│       └── manifest files
├── research/
│   ├── ml_new/                     # Training source, datasets, reports
│   │   └── tabpfn_experiment/
│   └── v6/                         # V6 archive and historical evidence
├── data/
│   └── raw/
├── deployment/                     # manifests, requirements, smoke tests
├── compatibility/                  # transitional wrappers for old imports
├── docs/
│   └── architecture/
├── requirements.txt
└── start_*.bat
```

## Git scope

The `.claude/launch.json` file is a local preview configuration and is intentionally not part of the release commit. Use `start_price_api.bat` or the documented `app.price_api.app:app` command instead.

- `app/` contains executable runtime source only.
- `artifacts/` contains loadable model packages only; no training scripts.
- `research/` contains source workbooks, built datasets, training scripts, reports, and experiments.
- `deployment/` contains release manifests and verification scripts.
- `compatibility/` is temporary and may be removed only after external callers switch imports.
- Original files are moved, not copied, after checksums are recorded.
- Dataset files and model bytes must retain their SHA-256 checksums.
