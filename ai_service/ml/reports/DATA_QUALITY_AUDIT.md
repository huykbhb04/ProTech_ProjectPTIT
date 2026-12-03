# ML data-quality audit — 2026-11-26

Source: `raw_crawled_v5.csv` (4,746 rows). The original raw and active model files were not overwritten. Reproduce with `python ai_service/ml/build_dataset_v6.py` from the repository root. The versioned output is `clean_dataset_v6_trusted.csv`, `clean_dataset_v6_quarantine.csv`, and `clean_dataset_v6_audit.json`.

## Location

- 11 rows have an unknown/invalid district. Do **not** infer Cầu Giấy from a missing district.
- 129 rows have no ward; 1 ward is an explicit synthetic centre marker.
- 1,378 rows have a ward string identical to their district (e.g. `Xã Gia Lâm` for `Gia Lâm`); they are quarantined pending source verification. This is a **suspicion**, not proof that every row is wrong.
- 3,227 rows passed the conservative location checks; 1,519 rows require source review. Passing these checks does **not** establish that a ward belongs to its district: a vetted ward-to-district gazetteer and manual sample review are still needed.

## Missing or unverified features

- Floor missing: 2,888 rows; total floors missing: 2,840.
- Bedrooms missing: 2,787; bathrooms missing: 3,390.
- In crawled data, a `0` amenity value can represent either an observed absence or a crawler default. Until field-level provenance exists, the v6 dataset treats such zeroes as **unverified** rather than observed negatives. For example, Wi-Fi has 3,418 unverified zeroes; air conditioning has 1,234.
- These counts are **not** proof that the corresponding feature is absent. They are counts for follow-up extraction or manual verification.

## Action for existing assigned districts

1. Preserve the original row and its `listing_id`/`source_url`/title. Join clean rows back to the raw source to inspect the original district; current clean values alone cannot tell whether Cầu Giấy was observed or defaulted.
2. If structured source data or a verified location resolves the district, record the value and evidence. Otherwise mark it unknown and exclude it from location-sensitive training; never automatically turn unknown into Cầu Giấy.
3. For floor/amenities, parse only explicit statements in a listing or source fields. Missing is distinct from 0. Train with missing-value support and indicators only after a feature contract and evaluation are ready.
4. Do not promote v6 to production until grouped/temporal evaluation, calibrated intervals and per-type performance gates have passed. Current V5.x models were trained with legacy assumptions.

## Candidate evaluation (not promoted)

`train_v6_candidate.py` fits an isolated CatBoost baseline using only location-screened rows. It retains missing numeric values, treats crawler zero amenities as unverified, uses no target encoding or unverified geo coordinates, and calibrates a 90% log-residual split-conformal interval on a separate calibration set. The full metrics and dataset SHA-256 are in `ai_service/data/v6_candidate_report.json`.

- Grouped-listing holdout: 2,064 fit / 517 calibration / 646 test. MAE **2,032,677 VND**, WAPE **30.54%**, R² **0.4513**.
- House segment: MAE **4,960,160 VND**, WAPE **44.33%**, R² **0.1053**. This is not good enough for promotion.
- Empirical 90% interval test coverage is **92.88% overall**, but **77.40% for houses**. The interval is too poorly calibrated for that group and the median width is 6.05 million VND.
- Unseen-district (Nam Từ Liêm) holdout: WAPE **46.03%**, R² **0.1153**. Geographic generalization is weak.
- A temporal test was not possible: fewer than three distinct crawl dates. Listing grouping found **zero duplicate groups** in the screened dataset; its holdout is not strong evidence against near-duplicate leakage.

**Decision: do not promote.** The existing production artifacts remain untouched. To advance, verify ambiguous wards and binary-zero semantics at the crawler/source level, collect dated independent listings, and improve the weak house/geographic slices before reconsidering model deployment.

## Targeted recrawl — 2026-11-26

A bounded verification crawl read 24 existing quarantined listing URLs: 8 each from bds123.vn, phongtro123.com and lozido.com, with a 2.5 second per-host delay and no raw/model overwrite. All 24 pages were fetched without 403/429 responses.

Only explicit page evidence was recorded in the sidecar files:

- 4 structured district facts.
- 3 ward facts; ward values identical to district remain marked for manual review, not trusted automatically.
- 8 floor facts and 2 total-floor facts.
- 26 explicit amenity facts (positive or explicitly negative). Missing text was not turned into zero.
- 15 listings have at least one explicit update; 3 still need manual review.
- The bds123 sample recovered no structured district and no amenity facts; it did recover one explicit floor. This does not prove the source is unusable, only that the selected pages did not expose parseable evidence under the conservative parser.

Outputs:

- `ai_service/data/recrawl_verification_v6_merged.jsonl` — evidence and proposed field updates, not a training dataset.
- `ai_service/data/recrawl_verification_v6_merged_report.json` — counts.
- `ai_service/ml/recrawl_verify.py` — bounded, robots-aware verifier.
- `ai_service/ml/merge_recrawl_evidence.py` — sidecar merger; it never overwrites raw/clean data.

The recovered facts should be reviewed and then joined back by `listing_id`/`source_url` before creating a new training dataset. They are not automatically promoted into v6 training data.
