# ML-new CatBoost deployment bundle

This folder is the deployment-preparation boundary for the independently trained ML-new CatBoost models.

## Runtime

- Runtime code: `../smart_proptech_ml_new/inference/`
- Model artifacts: `../smart_proptech_ml_new/models/<segment>/model.cbm`
- Metadata: `../smart_proptech_ml_new/models/<segment>/metadata.json`
- Dataset/report source: `../smart_proptech_ml_new/datasets/` and `../smart_proptech_ml_new/reports/`

## Tier contract

The API tier is named `ml_new_catboost`. It is a separate candidate tier from `v6_unified`.

- `ml_new_catboost` is attempted first only when the API configuration enables it.
- V6 remains the fallback tier when the ML-new runtime is disabled, unavailable, or errors during inference.
- The adapter does not import V6 code and does not alter the V6 feature contract.
- TabPFN remains experiment-only and is not part of this deployment bundle.

## Input policy

- `district` maps to `district_observed`.
- `ward` maps to `ward_observed`.
- Explicit model feature values take priority when supplied.
- `title` and `description` provide conservative utility evidence.
- Negated phrases such as `không có điều hòa` are not treated as positive evidence.
- A utility without explicit value or positive text evidence becomes `0`, matching the ML-new dataset convention (`1` means evidence found; `0` means not detected, not proof of absence).
- Missing numeric values remain `NaN`.
- Missing categorical values become `__MISSING__`.
- No default bedroom, bathroom, floor, total-floor, district, or ward value is fabricated.

## Promotion status

The artifacts are technically loadable and smoke-tested, but production promotion still requires:

1. business acceptance of the four segment models and target semantics;
2. API contract review with the teammate owning frontend/backend changes;
3. live HTTP canary and rollback testing;
4. an explicit environment-variable/configuration decision for enabling the tier.

Until those gates pass, this is a deployment candidate rather than an unconditional production default.
