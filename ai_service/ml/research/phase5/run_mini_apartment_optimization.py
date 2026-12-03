"""Phase 5.0 targeted Mini Apartment optimization.

Research-only: no production, contract, dataset or holdout changes.
"""
from __future__ import annotations
import argparse,hashlib,json,sys,time
from pathlib import Path
import numpy as np,pandas as pd
from catboost import CatBoostRegressor
from sklearn.model_selection import GroupKFold
from sklearn.metrics import mean_absolute_error,mean_squared_error,r2_score
from xgboost import XGBRegressor
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder
ROOT=Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path: sys.path.insert(0,str(ROOT))
from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig,build_group_keys
DATA=ROOT/'data/processed/clean_dataset_v6_trusted.csv'; MANIFEST=ROOT/'ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json'; SEEDS=(42,2025,2026,7777,20261126); LABEL='Căn hộ mini'; PROFILE='mini_apartment_g1'; HASH='dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903'
CAT={'cat_d5':{'depth':5,'iterations':500,'learning_rate':.035,'l2_leaf_reg':12},'cat_d6':{'depth':6,'iterations':800,'learning_rate':.03,'l2_leaf_reg':10},'cat_d7':{'depth':7,'iterations':500,'learning_rate':.03,'l2_leaf_reg':15}}
XGB={'xgb_base':{'n_estimators':220,'max_depth':5,'learning_rate':.05,'min_child_weight':5,'subsample':.85,'colsample_bytree':.85,'reg_lambda':5},'xgb_deep':{'n_estimators':320,'max_depth':7,'learning_rate':.035,'min_child_weight':8,'subsample':.85,'colsample_bytree':.85,'reg_lambda':10}}
def prep(x,cat,num):
 x=x[cat+num].copy()
 for c in cat:x[c]=x[c].fillna('unknown').astype(str)
 for c in num:x[c]=pd.to_numeric(x[c],errors='coerce')
 return x
def metric(y,p):
 y=np.asarray(y,float);p=np.asarray(p,float);e=p-y;ae=np.abs(e);r=ae/np.where(y!=0,np.abs(y),np.nan)
 return {'mae_vnd':float(ae.mean()),'rmse_vnd':float(np.sqrt(np.mean(e**2))),'r2':float(r2_score(y,p)) if np.unique(y).size>1 else None,'wape_pct':float(ae.sum()/np.abs(y).sum()*100),'bias_vnd':float(e.mean()),'underpred_pct':float((e<0).mean()*100),'within_10pct':float((r<=.1).mean()*100),'within_20pct':float((r<=.2).mean()*100),'within_30pct':float((r<=.3).mean()*100)}
def resolve_output_dir(raw_output_root:Path)->Path:
 out=(raw_output_root if raw_output_root.is_absolute() else ROOT/raw_output_root).resolve()
 forbidden={ROOT.resolve(),(ROOT/'data').resolve(),DATA.parent.resolve(),MANIFEST.parent.resolve(),(ROOT/'models').resolve(),(ROOT/'ml').resolve(),(ROOT/'ml/research/phase5').resolve(),(ROOT/'api').resolve()}
 if out in forbidden or any(out.is_relative_to((ROOT/'models'/sub).resolve()) for sub in ('v6_production','production','fallback','metadata')):
  raise ValueError(f'forbidden output_root: {out}')
 if out.exists() and any(out.iterdir()):
  raise FileExistsError(f'refusing to overwrite non-empty output directory: {out}')
 return out
def main(output_root:Path|None=None):
 if output_root is None:
  ap=argparse.ArgumentParser(description='Phase 5.0 Mini Apartment optimization'); ap.add_argument('--output-root',type=Path,required=True,help='Isolated output directory relative to ai_service/ or absolute (e.g. ml/research/phase5/run_01)'); output_root=ap.parse_args().output_root
 OUT=resolve_output_dir(output_root); OUT.mkdir(parents=True,exist_ok=True); assert hashlib.sha256(DATA.read_bytes()).hexdigest()==HASH
 df=pd.read_csv(DATA,low_memory=False); m=json.loads(MANIFEST.read_text(encoding='utf-8')); assigns=m['segments'][PROFILE]['assignments']; dev=[x['row_id'] for x in assigns if x['partition']=='development']; d=df.loc[dev].copy().reset_index(drop=True); y=d.price_vnd.to_numpy(float); groups=build_group_keys(d).to_numpy(object); p=V6_FOUNDATION_CONTRACT.profile(PROFILE); cat=list(p.categorical_features);num=list(p.numerical_features+p.target_derived_features); rows=[]; cfg=GroupOOFConfig(group_cols=('property_type','district'),n_splits=5,smoothing=8,seed=42,min_train_groups=5)
 for seed in SEEDS:
  for fold,(tr,va) in enumerate(GroupKFold(3).split(d,y,groups)):
   b=V6FeatureBuilderV31(profile_id=PROFILE,oof_config=cfg); trb=b.fit_transform_oof(d.iloc[tr],y[tr],groups[tr]); vab=b.transform(d.iloc[va]); tx=prep(trb.frame,cat,num);vx=prep(vab.frame,cat,num)
   for cid,params in CAT.items():
    model=CatBoostRegressor(**params,loss_function='RMSE',random_seed=seed,verbose=False,allow_writing_files=False,cat_features=cat,thread_count=-1); t=time.perf_counter();model.fit(tx,np.log1p(y[tr])); pr=np.expm1(model.predict(vx));rows.append({'seed':seed,'fold':fold,'model':cid,'train_seconds':time.perf_counter()-t,**metric(y[va],pr)})
   for cid,params in XGB.items():
    model=Pipeline([('prep',ColumnTransformer([('cat',Pipeline([('imputer',SimpleImputer(strategy='constant',fill_value='unknown')),('ohe',OneHotEncoder(handle_unknown='ignore',sparse_output=False))]),cat),('num',SimpleImputer(strategy='median',add_indicator=True),num)],remainder='drop')),('model',XGBRegressor(**params,objective='reg:squarederror',random_state=seed,n_jobs=-1,tree_method='hist',verbosity=0))]);t=time.perf_counter();model.fit(tx,np.log1p(y[tr]));pr=np.expm1(model.predict(vx));rows.append({'seed':seed,'fold':fold,'model':cid,'train_seconds':time.perf_counter()-t,**metric(y[va],pr)})
 out={'dataset_sha256':HASH,'contract_version':V6_FOUNDATION_CONTRACT.version,'builder_version':'v6_builder_v3_1','segment':PROFILE,'dev_rows':len(d),'final_holdout_used':False,'seeds':list(SEEDS),'folds':3,'results':rows};(OUT/'fold_results.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8');pd.DataFrame(rows).to_csv(OUT/'fold_results.csv',index=False);pd.DataFrame(rows).groupby('model').agg({k:['mean','std'] for k in ['mae_vnd','rmse_vnd','r2','wape_pct','bias_vnd','underpred_pct','within_10pct','within_20pct','within_30pct','train_seconds']}).to_csv(OUT/'summary.csv');print('phase5_experiment=PASS',len(rows))
if __name__=='__main__':main()
