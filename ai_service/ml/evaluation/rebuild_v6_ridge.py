from __future__ import annotations

import argparse
import hashlib
import json
import pickle
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.model_selection import GroupKFold

from ml.evaluation.run_v6_phase2_2_experiments import make_model, prepare_frame
from ml.features.v6_builder_v3_1 import BUILDER_LIFECYCLE_VERSION, V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys

ROOT = Path(__file__).resolve().parents[2]
PROFILE = 'apartment'
SEED = 20261126
DATASET_HASH = 'dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903'


def rebuild(destination: Path) -> None:
    dataset = ROOT / 'data/processed/clean_dataset_v6_trusted.csv'
    if hashlib.sha256(dataset.read_bytes()).hexdigest() != DATASET_HASH:
        raise ValueError('Trusted dataset hash mismatch')
    manifest_path = ROOT / 'ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json'
    split = json.loads(manifest_path.read_text(encoding='utf-8'))['segments'][PROFILE]
    raw = pd.read_csv(dataset, dtype={'listing_id': str})
    assignments = split['assignments']
    ids = [row['row_id'] for row in assignments]
    if len(set(ids)) != len(ids) or set(ids) != set(raw.index[raw.property_type.eq(split['label'])]):
        raise ValueError('Apartment split coverage mismatch')
    groups = build_group_keys(raw.loc[ids])
    if groups.tolist() != [row['group_id'] for row in assignments]:
        raise ValueError('Apartment group identity mismatch')
    dev = [row['row_id'] for row in assignments if row['partition'] == 'development']
    test = [row['row_id'] for row in assignments if row['partition'] == 'final_test']
    if len(dev) != 495 or len(test) != 124 or set(groups.loc[dev]) & set(groups.loc[test]):
        raise ValueError('Apartment split boundary mismatch')
    frame = raw.loc[dev].drop(columns='price_vnd')
    target = raw.loc[dev, 'price_vnd'].to_numpy(dtype=float)
    if not np.isfinite(target).all() or (target <= 0).any():
        raise ValueError('Invalid development targets')
    keys = groups.loc[dev].to_numpy()
    profile = V6_FOUNDATION_CONTRACT.profile(PROFILE)
    cat = list(profile.categorical_features)
    num = list(profile.numerical_features + profile.target_derived_features)
    config = GroupOOFConfig(group_cols=('property_type', 'district'), seed=SEED)
    params = {'alpha': 10.0}

    def fit(rows):
        builder = V6FeatureBuilderV31(profile_id=PROFILE, oof_config=config)
        features = builder.fit_transform_oof(frame.iloc[rows], target[rows], keys[rows]).frame
        model = make_model('Ridge', params, cat, num, SEED)
        model.fit(prepare_frame(features, cat, num), np.log1p(target[rows]))
        return model, builder

    oof = np.full(len(frame), np.nan)
    for train, valid in GroupKFold(3).split(frame, groups=keys):
        if set(keys[train]) & set(keys[valid]):
            raise ValueError('Calibration group overlap')
        model, builder = fit(train)
        features = builder.transform(frame.iloc[valid]).frame
        oof[valid] = model.predict(prepare_frame(features, cat, num))
    if not np.isfinite(oof).all():
        raise ValueError('Non-finite OOF predictions')
    ratios = np.exp(np.clip(np.log1p(target) - oof, -3, 3))
    factor = float(np.clip(ratios.mean(), .95, 1.35))
    edges = np.quantile(oof, [1 / 3, 2 / 3])
    bins = np.digitize(oof, edges)
    policy = {
        'mode': 'conditional_smearing',
        'segment_smearing_factor': factor,
        'quantile_edges_log1p': edges.tolist(),
        'bin_factors': {
            str(i): float(np.clip(ratios[bins == i].mean(), .95, 1.35)) if (bins == i).sum() >= 20 else factor
            for i in range(3)
        },
    }
    model, builder = fit(np.arange(len(frame)))
    builder.fit_full(frame, target, keys)
    artifact = {
        'model': model, 'builder_state': builder.state_dict(), 'profile_id': PROFILE,
        'contract_version': V6_FOUNDATION_CONTRACT.version, 'builder_lifecycle_version': BUILDER_LIFECYCLE_VERSION,
        'feature_fingerprint': builder.fingerprint, 'algorithm': 'Ridge', 'config_id': 'ridge_a10',
        'training_configuration': params, 'target_transformation': 'log1p', 'retransformation_policy': policy,
        'selection_status': 'SELECTED_WITH_TAIL_LIMITATION', 'dev_rows': len(frame),
    }
    if tuple(model.feature_names_in_) != profile.ordered_features:
        raise ValueError('Rebuilt model feature order mismatch')
    features = builder.transform(frame.iloc[:10]).frame
    payload = pickle.dumps(artifact, protocol=pickle.HIGHEST_PROTOCOL)
    restored = pickle.loads(payload)
    np.testing.assert_array_equal(model.predict(features), restored['model'].predict(features))
    with destination.open('xb') as handle:
        handle.write(payload)
    print(json.dumps({'rows': len(frame), 'policy': policy, 'sha256': hashlib.sha256(payload).hexdigest()}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('destination', type=Path)
    rebuild(parser.parse_args().destination)
