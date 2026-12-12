# Phase 2 — Feature Engineering Optimization Report

Date: 2026-12-01  
Status: **PASS_WITH_LIMITATIONS — RETAIN BASELINE FEATURE CONTRACT**

## A. Feature inventory

- Trusted dataset: 3,227 rows, 71 source columns.
- Dataset SHA256: `DAB50488D8ECEE71278C2BC045B833A7B07E06F8DBB7463BF0DC54B1A9146903`.
- Contract: `v6_foundation_3`.
- Builder: `v6_builder_v3_1`.
- Contract features:
  - Room: 31.
  - Mini Apartment/G1: 31.
  - Apartment: 30.
  - House: 30.
- Final holdout used: **false**.
- Development split/folds: existing Phase 2 grouped split and three identical GroupKFold folds.
- CatBoost hyperparameters: unchanged from Phase 2.2 baselines.

Research evidence:

- `ml/research/phase2/feature_inventory.json`
- `ml/research/phase2/experiment_metadata.json`

### Feature groups

- Property: area, bedrooms, bathrooms, floor, total floors.
- Geographic: district, verified ward.
- Amenities: available binary/nullable amenity fields.
- Furniture: furniture level and alley type where contracted.
- Derived: amenity score, area per bedroom, log area.
- Target-derived: TE, OOF PPM and prior-price features.
- Candidate interactions: bounded area-room, floor ratio, district-property and furniture-property interactions.

### Risk classification

- **CORE:** area, log area, segment-specific property fields.
- **USEFUL:** district, furniture, contracted amenities, total floors where available.
- **RISKY but lifecycle-safe:** target-derived fields; must remain group-aware OOF.
- **REDUNDANCY CANDIDATE:** `oof_ppm_*` and `prior_price_*` currently represent the same stat-map semantics in the base Foundation implementation. This is a contract-change proposal only; no contract change was made.
- **UNAVAILABLE:** frontage, renovation and exact property coordinates; they were not created or inferred.

## B. Feature importance

PredictionValuesChange was collected per segment and fold.

Top mean features:

### Room

1. `log_area`
2. `area_m2`
3. `furniture_level`
4. `te_type_dist_ward`
5. `oof_ppm_dist`
6. `district`

### Mini Apartment/G1

1. `log_area`
2. `area_m2`
3. `district`
4. `te_type_district`
5. `prior_price_dist`
6. `furniture_level`

### Apartment

1. `log_area`
2. `area_m2`
3. `furniture_level`
4. `district`
5. `te_type_dist_ward`
6. ward/district PPM features

### House

1. `total_floors`
2. `log_area`
3. `alley_type`
4. `area_m2`
5. `district`
6. `has_elevator`

Evidence:

`ml/research/phase2/feature_importance_prediction_values_change.csv`

Feature importance was treated as diagnostic evidence, not a removal rule.

## C. Redundancy

### Confirmed code-level redundancy candidate

`prior_price_dist`/`prior_price_ward` currently use the same group statistics as `oof_ppm_dist`/`oof_ppm_ward` rather than converting PPM back to absolute price. The pairs therefore duplicate target-derived information under the current Foundation contract.

Ablation did not support removing all target-derived fields globally:

- Room worsened when target-derived features were removed.
- Apartment worsened when target-derived features were removed.
- Mini worsened slightly on MAE/WAPE.
- House improved on mean MAE/WAPE when they were removed, but the result is segment-specific and fold variability remains high.

Recommendation:

- Keep the current target-derived set for production compatibility.
- In a future contract proposal, test removal of only the duplicate `prior_price_*` pair rather than dropping the entire target-derived group.

### Low-value candidates

- Furniture group had little or slightly negative mean contribution in Room/Mini, but dropping it did not improve all metrics or stability consistently.
- Amenities appeared low-value in Apartment mean MAE but improved other segment performance and should not be removed globally.
- Geographic fields were not universally beneficial under CatBoost, but remain important in feature importance and cannot be removed based on one ablation mean.

## D. Interaction results

Tested as one bounded group:

- `area_x_bedrooms`
- `area_x_bathrooms`
- `floor_ratio`
- `district_x_property_type`
- `furniture_x_property_type`

Outcome:

- Room: worse MAE/WAPE than baseline.
- Apartment: worse MAE/WAPE than baseline.
- Mini Apartment/G1: approximately 0.65% lower MAE, but ±20% accuracy and stability did not improve consistently.
- House: approximately 0.26% lower MAE, but bias worsened and improvement was too small relative to fold variation.

Decision: **Do not add the interaction group to the production contract.**

## E. Ablation summary

Mean development-CV MAE:

| Segment | Baseline | Best observed variant | Best MAE | Decision |
|---|---:|---|---:|---|
| Room | 692,810 | drop geographic | 691,859 | Retain baseline; gain ~0.14% is not stable/meaningful. |
| Mini Apartment/G1 | 870,547 | drop furniture | 861,350 | Research candidate only; metric trade-offs and fold variance are large. |
| Apartment | 2,221,220 | drop geographic | 2,187,741 | Research candidate only; R² improves but geographic importance remains non-trivial and contract change is not justified by 3 folds alone. |
| House | 4,561,138 | drop target-derived | 4,447,815 | Segment-specific proposal only; House remains NOT_READY and data-quality limits dominate. |

Evidence:

- `ml/research/phase2/feature_ablation_results.csv`
- `ml/research/phase2/feature_set_comparison.csv`

No candidate met all replacement criteria across MAE, WAPE, RMSE, bias, fold stability and inference compatibility.

## F. Segment optimization

### Room

- Area/log-area dominate.
- Furniture, district and target-derived location features remain useful.
- No meaningful interaction gain.
- Recommendation: retain baseline 31-feature contract.

### Apartment

- Area/log-area dominate; furniture and district matter.
- Geographic ablation improved mean metrics modestly, but this conflicts with importance evidence and does not resolve high-price-tail limitations.
- Recommendation: retain baseline 30-feature contract and collect premium/building features rather than removing geography now.

### Mini Apartment/G1

- Area, district and target-derived district signals dominate.
- Dropping furniture or bounded interactions improved mean MAE slightly, but fold variation exceeds the practical gain.
- Recommendation: keep baseline; do not create a new winner or contract from this result.

### House

- Total floors, alley type, area and district are the strongest available signals.
- Removing target-derived features improved mean metrics, suggesting current local-price maps may be noisy for House.
- However House remains constrained by missing frontage, actual floors, renovation and construction information.
- Recommendation: contract-change proposal for House-only target-derived simplification after better data collection; no production change now.

## G. Final recommendation

### Keep

- Existing `v6_foundation_3` feature profiles.
- `v6_builder_v3_1` lifecycle.
- Current production Room and Apartment feature sets.
- Group-aware OOF for all target-derived fields.

### Research further

1. House-only ablation of duplicate/noisy target-derived fields.
2. Mini-only reduced furniture profile.
3. Apartment geographic simplification only with more seeds and premium-tail evidence.
4. A contract proposal that removes only redundant `prior_price_*` fields while retaining TE/PPM fields.

### Do not use

- The tested bounded interaction group as a production addition.
- Any inferred frontage, renovation, exact coordinate or floor data.
- A universal reduced feature set across all segments.

### Required for Phase 3

Any contract change must be versioned separately and rerun through compatibility, fingerprint, serialization, leakage and inference-parity gates. This Phase 2 did not modify the contract or production artifacts.

## H. Phase status

**PASS_WITH_LIMITATIONS**

- Feature inventory: completed.
- PredictionValuesChange importance: completed per fold and segment.
- Redundancy analysis: completed.
- Bounded interactions: completed.
- Group ablation: completed.
- Segment analysis: completed.
- Final holdout: protected and unused.
- Production assets: unchanged.
- New production candidate: none.
- Baseline recommendation: retain current feature contract.

Phase 2 stops here. CatBoost hyperparameter tuning and Phase 3 were not started.
