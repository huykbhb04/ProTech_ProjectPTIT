# Phase 0.4 & Phase 1 — Dataset Quality Report

Date: 2026-12-01  
Status: **PHASE 0.4 COMPLETED — PHASE 1 PASS_WITH_LIMITATIONS**

## A. PHASE 0.4

### Archive verification

- Archived location: `models/archive/v6_phase2_aborted/`.
- Archived runs:
  - `run_20261127_01/`
  - `run_20261127_02/`
- Archived files: **4**.
- Source directories are absent.
- Destination was absent before archive.
- No overwrite occurred.
- Before/after SHA256: **4/4 matched**.

### Production verification

- V6 manifest exists and parses.
- V6 promotion record exists and parses.
- Registry exists and parses.
- Trusted dataset exists.
- Room and Apartment enabled artifacts exist.
- V5.5 production artifacts exist.
- V5.4 fallback artifacts exist.
- Phase 2 Run 03 remains present.
- Phase 2.2 Run 05 remains present.
- V6 runtime loads with no segment load errors.
- Room and Apartment remain enabled.
- Mini Apartment/G1 and House remain explicit `NOT_READY`.

### Errors / limitations

- No Phase 0.4 integrity error was found.
- The API/launcher was not modified.
- No `__pycache__` cleanup was performed.

## B. DATASET OVERVIEW

Dataset:

`data/processed/clean_dataset_v6_trusted.csv`

- SHA256: `DAB50488D8ECEE71278C2BC045B833A7B07E06F8DBB7463BF0DC54B1A9146903`
- Rows: **3,227**.
- Columns: **71**.
- Target: `price_vnd`.
- Exact duplicate rows: **0**.
- `listing_id`: 3,227 unique, 0 missing, 0 duplicated values.
- `source_url`: 3,227 unique, 0 missing, 0 duplicated values.
- `raw_title`: 259 missing; 313 rows participate in repeated title values.
- Area: no missing values in the trusted dataset.
- Ward: no missing values in the trusted dataset.

The direct machine-readable audit is:

`ml/reports/PHASE1_DATASET_AUDIT.json`

## C. DATA QUALITY

### Target

- Unit: VND/month.
- Missing: **0**.
- Non-numeric: **0**.
- Negative: **0**.
- Zero: **0**.
- Minimum: 600,000 VND.
- Median: 4,600,000 VND.
- Mean: approximately 6,536,972 VND.
- P95: 15,000,000 VND.
- P99: 35,000,000 VND.
- Maximum: 80,000,000 VND.

The high-price tail is extreme but not proven invalid. It must not be deleted automatically.

### Missing values

Optional feature missingness is substantial and segment-dependent:

- Room: high missingness in fingerprint, floors, bathrooms, bedrooms, floor and amenities.
- Mini Apartment/G1: high missingness in bathrooms, fingerprint, floors, bedrooms, loft, floor and amenities.
- Apartment: very high missingness in total floors, fingerprint, private bathroom, Wi-Fi, floor and bathrooms.
- House: near-total missingness in fingerprint, high missingness in Wi-Fi, balcony, elevator, free hours, private bathroom, fridge and loft.

These are primarily natural/crawl sparsity, not confirmed invalid data. The V6 contract explicitly preserves missing numeric values and does not justify blanket median filling or fabricated defaults.

### Duplicates

- Exact full-row duplicates: none.
- Exact listing ID duplicates: none.
- Exact URL duplicates: none.
- Phase 2.1 probable duplicate audit: 37 highly probable pairs; 13 crossed development/final-test partitions.
- Maximum reported test contamination: 3.68% in House.

The probable pairs are not sufficient evidence to delete rows globally. They include reposts and similar listings whose identity cannot always be proven from the current schema.

### Outliers

No automatic outlier removal was performed. Extreme price, area or price-per-m² observations were not proven invalid. They remain valid-or-uncertain observations and must be handled by model robustness/tail analysis rather than destructive deletion.

### Contract compatibility

- Contract: `v6_foundation_3`.
- Final builder: `v6_builder_v3_1`.
- Target-derived fields are generated through group-aware OOF lifecycle.
- No unsupported fields were added.
- No synthetic location or default physical property values were introduced.

## D. SEGMENT QUALITY

| Segment | Rows | Share | Median price | Main quality observation |
|---|---:|---:|---:|---|
| Room | 1,262 | 39.1% | 3,300,000 | Largest segment; optional fields are sparse. |
| Mini Apartment/G1 | 532 | 16.5% | 4,500,000 | Smaller segment; Ridge/CatBoost evidence remains tied. |
| Apartment | 619 | 19.2% | 7,500,000 | High-price tail and optional building fields are sparse. |
| House | 814 | 25.2% | 8,000,000 | Missing physical house features are the main risk. |

### Room

- Sufficient volume.
- No invalid target values.
- High optional-feature missingness.
- CatBoost is the approved V6 candidate.

### Mini Apartment/G1

- Smaller sample size.
- No invalid target values.
- Missing optional fields are high.
- No clear model winner; no candidate should be fabricated.

### Apartment

- Sufficient volume for a candidate.
- High missingness in building/floor/amenity fields.
- Ridge is approved with high-price-tail limitation.

### House

- Adequate row count but insufficient physical property signals.
- Missingness is especially high for house-relevant features.
- No production-ready V6 candidate should be created from cleaning alone.

## E. SOURCE & GEOGRAPHIC QUALITY

- `listing_id` and `source_url` are complete and unique in the trusted data.
- District and ward coverage is present for the trusted rows.
- Phase 2/2.1 identity and group audits found no exact ID/URL group crossing the split.
- Probable repost/similarity pairs remain a documented contamination risk, not a confirmed invalid-data set.
- No evidence justifies removing an entire source.
- No reliable property-level coordinates were established for safe geographic enrichment.
- No district/ward inference or synthetic location was introduced.

Source differences and geographic distribution should be monitored in future recrawls; they are not grounds for destructive cleanup in this phase.

## F. LEAKAGE & SPLIT

Phase 2.1 leakage audit status: **PASS**.

Verified:

- Outer GroupShuffleSplit development/final-test disjointness for all four segments.
- Inner GroupKFold disjointness.
- Fold-local target-derived feature fitting.
- Validation target mutation invariance.
- Final candidate fitting only on development rows.
- Serialization/inference round-trip without validation/test target.

The final holdout remains protected and was not used to select data-cleaning decisions or the TabPFN experiment.

Non-blocking historical observation:

- The base builder’s `fit_full()` had a raw-ward discrepancy; final artifacts use `v6_builder_v3_1`, which fixes it.

## G. CLEANING RESULTS

### Trusted dataset

- Records before: 3,227.
- Records after: 3,227.
- Records removed: 0.
- Records changed: 0.
- Trusted dataset SHA256 unchanged.

### Candidate dataset

**No candidate dataset was created.**

Reason:

- No confirmed-invalid target or identifier rows were found.
- Exact duplicates are absent.
- Probable duplicates are not sufficiently proven for deletion.
- Missing values are contract-supported natural sparsity.
- Outliers are not proven invalid.
- Category/source normalization requiring changes was not established with enough evidence.

No cleaning pipeline was applied because a destructive or value-changing candidate would not be evidence-based.

## H. FINAL DECISION

### Trusted dataset status

**PASS_WITH_LIMITATIONS**

The trusted dataset is valid for the current V6 Foundation and Phase 2 workflow. It has no confirmed target/ID corruption or exact duplicate rows.

### Candidate dataset status

**NOT CREATED — NOT NEEDED FOR THIS PHASE**

### Recommended dataset for Phase 2

Continue using:

`data/processed/clean_dataset_v6_trusted.csv`

Do not replace it with a cleaned candidate in this phase.

### Remaining risks

1. Optional feature sparsity, especially House and Apartment building features.
2. High-price tail underrepresentation for Apartment.
3. 37 probable duplicate pairs identified by Phase 2.1.
4. One crawl-date limitation; no temporal generalization evidence.
5. Mini Apartment/G1 has no clear winner.
6. House lacks reliable frontage/floor/renovation features.

## I. PHASE STATUS

- Phase 0.4: **COMPLETED**.
- Phase 1.1 Dataset Audit: **PASS_WITH_LIMITATIONS**.
- Phase 1.2 Data Cleaning: **PASS — no destructive cleaning required**.
- Phase 1.3 Segment/Source Analysis: **PASS_WITH_LIMITATIONS**.
- Phase 1.4 Leakage/Split Audit: **PASS** based on existing verified audit evidence.
- Overall Phase 1: **PASS_WITH_LIMITATIONS**.

## J. NEXT ACTION

Before Phase 2 or CatBoost optimization:

1. Preserve the trusted dataset unchanged.
2. Keep the current V6 contract and builder unchanged.
3. Treat missingness as a modeling/data-collection risk, not an automatic imputation target.
4. Consider future data collection for House physical features and Apartment premium features.
5. Consider a future deduplication policy for probable reposts only after a domain-approved identity rule exists.
6. Do not start tuning or model benchmark work as part of this Phase 1 deliverable.

Phase 1 stops here and does not start Phase 2.
