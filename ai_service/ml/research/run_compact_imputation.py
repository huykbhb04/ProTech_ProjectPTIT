from __future__ import annotations
import hashlib,json,sys,time
from pathlib import Path
import numpy as np,pandas as pd
from catboost import CatBoostRegressor
from sklearn.model_selection import GroupKFold
from sklearn.metrics import mean_absolute_error
ROOT=Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:sys.path.insert(0,str(ROOT))
from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig,build_group_keys
DATA=ROOT/'data/processed/clean_dataset_v6_trusted.csv';MANIFEST=ROOT/'ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json';OUT=ROOT/'ml/research/imputation_compact';HASH='dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903';SEG={'room':'Phòng trọ','mini_apartment_g1':'Căn hộ mini','apartment':'Căn hộ chung cư','house':'Nhà nguyên căn'};CFG={'room':dict(depth=5,iterations=300,learning_rate=.05,l2_leaf_reg=12),'mini_apartment_g1':dict(depth=6,iterations=800,learning_rate=.03,l2_leaf_reg=10),'apartment':dict(depth=6,iterations=220,learning_rate=.05,l2_leaf_reg=6),'house':dict(depth=6,iterations=220,learning_rate=.05,l2_leaf_reg=6)}
def prep(x,cat,num):
 o=x[cat+num].copy()
 for c in cat:o[c]=o[c].fillna('unknown').astype(str)
 for c in num:o[c]=pd.to_numeric(o[c],errors='coerce')
 return o
def main():
 assert hashlib.sha256(DATA.read_bytes()).hexdigest()==HASH;df=pd.read_csv(DATA,low_memory=False);m=json.loads(MANIFEST.read_text(encoding='utf-8'));rows=[];cfg=GroupOOFConfig(group_cols=('property_type','district'),n_splits=5,smoothing=8,seed=42,min_train_groups=5)
 for pid,label in SEG.items():
  ids=[x['row_id'] for x in m['segments'][pid]['assignments'] if x['partition']=='development'];d=df.loc[ids].copy().reset_index(drop=True);y=d.price_vnd.to_numpy(float);g=build_group_keys(d).to_numpy(object);p=V6_FOUNDATION_CONTRACT.profile(pid);cat=list(p.categorical_features);num=list(p.numerical_features+p.target_derived_features)
  for fold,(tr,va) in enumerate(GroupKFold(3).split(d,y,g)):
   b=V6FeatureBuilderV31(profile_id=pid,oof_config=cfg);trb=b.fit_transform_oof(d.iloc[tr],y[tr],g[tr]);vab=b.transform(d.iloc[va]);
   for variant in ('native','group_median'):
    tx=trb.frame.copy();vx=vab.frame.copy()
    if variant=='group_median':
     for c in num:
      med=tx.groupby(['district'],dropna=False)[c].transform('median'); global_med=tx[c].median(); tx[c]=tx[c].fillna(med).fillna(global_med); vx[c]=vx[c].fillna(global_med)
    model=CatBoostRegressor(**CFG[pid],loss_function='RMSE',random_seed=42,verbose=False,allow_writing_files=False,cat_features=cat,thread_count=-1);model.fit(prep(tx,cat,num),np.log1p(y[tr]));pred=np.expm1(model.predict(prep(vx,cat,num)));rows.append({'segment':pid,'fold':fold,'variant':variant,'mae_vnd':float(mean_absolute_error(y[va],pred))})
 OUT.mkdir(parents=True,exist_ok=True);(OUT/'compact.json').write_text(json.dumps({'dataset_sha256':HASH,'final_holdout_used':False,'rows':rows},indent=2),encoding='utf-8');pd.DataFrame(rows).to_csv(OUT/'compact.csv',index=False);print(pd.DataFrame(rows).groupby(['segment','variant']).mae_vnd.mean().to_string())
if __name__=='__main__':main()
