# ai_service clean layout

The canonical layout is now active. Runtime source, model artifacts, research inputs, compatibility wrappers, and deployment checks have distinct locations.

```text
ai_service/
├── app/
│   ├── price_api/              # canonical Price API
│   ├── general_ai/             # OCR, amenity, matching runtime
│   ├── shared/                 # runtime shared constants
│   └── artifacts/v6_fallback/  # importable V6 inference package
├── artifacts/
│   ├── ml_new_catboost/models/ # four ML-new CatBoost artifacts
│   └── v6_fallback/bundle/     # V6 models, metadata, manifest, inference source
├── research/
│   ├── ml_new/project/         # source, datasets, training, reports, TabPFN
│   └── v6/archive/release_evidence/
├── compatibility/              # transitional old-import wrappers
├── deployment/                 # manifests and tests
└── docs/architecture/
```

The original top-level runtime/research paths were moved rather than duplicated. No model, source workbook, built dataset, or archive was deleted.
