"""Package a research-only Room/Mini V6 bundle without modifying production."""
from __future__ import annotations
import hashlib,json,pickle,re,shutil,sys
from pathlib import Path
import numpy as np,pandas as pd
from catboost import CatBoostRegressor
ROOT=Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:sys.path.insert(0,str(ROOT))
from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31,BUILDER_LIFECYCLE_VERSION
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig,build_group_keys
DATA=ROOT/'data/processed/clean_dataset_v6_trusted.csv';SPLIT=ROOT/'ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json';OUT=ROOT/'models/candidates/v6_room_mini_research';HASH='dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903';SEED=20261126
def layout(s):
 s=str(s or '').lower()
 if re.search(r'3\s*(ngủ|pn)|3n1k',s):return '3n1k'
 if re.search(r'2\s*(ngủ|pn)|2n1k|2n2k',s):return '2n1k_or_2n2k'
 if re.search(r'1\s*(ngủ|pn)|1n1k|1k1n',s):return '1n1k'
 if re.search(r'studio|khép kín|khep kin',s):return 'studio_enclosed'
 if re.search(r'gác|duplex',s):return 'compact_loft'
 return 'unknown'
def enrich(frame,raw,profile):
 x=frame.copy(); nums=[]
 for c in profile.ordered_features:
  n=f'is_missing__{c}';x[n]=x[c].isna().astype(float);nums.append(n)
 x['unit_layout_research']=raw.raw_title.map(layout).to_numpy();return x,['unit_layout_research'],nums
def main():
 if OUT.exists():raise FileExistsError(OUT)
 assert hashlib.sha256(DATA.read_bytes()).hexdigest()==HASH;df=pd.read_csv(DATA,low_memory=False);m=json.loads(SPLIT.read_text(encoding='utf-8'));OUT.mkdir(parents=True)
 ids=[x['row_id'] for x in m['segments']['mini_apartment_g1']['assignments'] if x['partition']=='development'];d=df.loc[ids].copy().reset_index(drop=True);y=d.price_vnd.to_numpy(float);g=build_group_keys(d).to_numpy(object);p=V6_FOUNDATION_CONTRACT.profile('mini_apartment_g1');cfg=GroupOOFConfig(group_cols=('property_type','district'),n_splits=5,smoothing=8,seed=SEED,min_train_groups=5);oof=V6FeatureBuilderV31(profile_id='mini_apartment_g1',oof_config=cfg);batch=oof.fit_transform_oof(d,y,g);x,addcat,addnum=enrich(batch.frame,d,p);cat=list(p.categorical_features)+addcat;num=list(p.numerical_features+p.target_derived_features)+addnum
 for c in cat:x[c]=x[c].fillna('unknown').astype(str)
 for c in num:x[c]=pd.to_numeric(x[c],errors='coerce')
 model=CatBoostRegressor(depth=6,iterations=800,learning_rate=.03,l2_leaf_reg=10,loss_function='RMSE',random_seed=SEED,verbose=False,allow_writing_files=False,cat_features=cat,thread_count=-1);model.fit(x[cat+num],np.log1p(y));full=V6FeatureBuilderV31(profile_id='mini_apartment_g1',oof_config=cfg);full.fit_full(d,y,g);artifact={'model':model,'builder_state':full.state_dict(),'profile_id':'mini_apartment_g1','contract_version':V6_FOUNDATION_CONTRACT.version,'builder_lifecycle_version':BUILDER_LIFECYCLE_VERSION,'feature_fingerprint':full.fingerprint,'algorithm':'CatBoost','config_id':'cat_d6_missing_layout_research','training_configuration':{'depth':6,'iterations':800,'learning_rate':.03,'l2_leaf_reg':10},'target_transformation':'log1p','retransformation_policy':{'mode':'original_expm1'},'selection_status':'RESEARCH_READY_NOT_FINAL_VALIDATED','research_only':True,'dev_rows':len(d),'additional_categorical_features':addcat,'additional_numerical_features':addnum,'feature_enrichment':{'unit_layout_research':'title_regex_v1','missing_indicators':'builder_output_isna_before_model_boundary'}}
 mini=OUT/'mini_apartment_v6_research.pkl';mini.write_bytes(pickle.dumps(artifact,pickle.HIGHEST_PROTOCOL));shutil.copy2(ROOT/'models/v6_production/room_v6.pkl',OUT/'room_v6.pkl');manifest={'version':'v6_room_mini_research_1','contract_version':'v6_foundation_3','builder_lifecycle_version':'v6_builder_v3_1','research_only':True,'final_validation':'BLOCKED_NOT_RUN','segments':{'Phòng trọ':{'profile_id':'room','status':'READY','algorithm':'CatBoost','config_id':'cb_d5_lr05_i300_l2_12','artifact':'room_v6.pkl','retransformation':'segment_smearing'},'Căn hộ mini':{'profile_id':'mini_apartment_g1','status':'RESEARCH_READY','algorithm':'CatBoost','config_id':'cat_d6_missing_layout_research','artifact':'mini_apartment_v6_research.pkl','retransformation':'original_expm1','limitations':['Development-only evidence; no final holdout validation','Layout inferred from optional title; unknown when absent']},'Căn hộ chung cư':{'profile_id':'apartment','status':'NOT_IN_RESEARCH_BUNDLE','reason':'Outside current Room/Mini scope'},'Nhà nguyên căn':{'profile_id':'house','status':'NOT_IN_RESEARCH_BUNDLE','reason':'Outside current Room/Mini scope'}}};(OUT/'v6_manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8');meta={'artifact_sha256':hashlib.sha256(mini.read_bytes()).hexdigest(),'dataset_sha256':HASH,'final_holdout_used':False,'research_only':True,'dev_rows':len(d),'contract_fingerprint':full.fingerprint};(OUT/'mini_apartment_v6_research.meta.json').write_text(json.dumps(meta,indent=2),encoding='utf-8');print(json.dumps(meta))
if __name__=='__main__':main()
