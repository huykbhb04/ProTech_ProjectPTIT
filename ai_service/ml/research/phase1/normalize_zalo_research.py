import csv,json
from pathlib import Path
root=Path(r'D:\DA\ProTech_ProjectPTIT-hieu\ai_service'); src=root/'ml/data/research/phase1/zalo_parsed.jsonl'; out=root/'ml/data/research/phase1/zalo_normalized_dedup.csv'; meta_out=root/'ml/data/research/phase1/zalo_normalized_meta.json'
seen=set(); rows=[]; malformed=0
for line in src.read_text(encoding='utf-8').splitlines():
 try:r=json.loads(line)
 except Exception:malformed+=1;continue
 key=r.get('block_hash') or r.get('source_url')
 if not key or key in seen:continue
 seen.add(key)
 # Keep only model-relevant fields and provenance; do not copy raw text or PII.
 rows.append({
  'source_name':r.get('source_name'),'source_file':r.get('source_file'),'block_hash':key,
  'property_type_research':r.get('property_type_research'),'classification_evidence':r.get('classification_evidence'),
  'district_observed':r.get('district_observed'),'address_observed':r.get('address_observed'),
  'area_m2':r.get('area_m2'),'price_vnd':r.get('price_vnd'),'unit_layout_type':r.get('unit_layout_type'),
  'commission_pct':r.get('commission_pct'),'commission_period':r.get('commission_period'),'commission_state':r.get('commission_state'),
  'provenance_state':r.get('provenance_state'),'privacy_redacted':True,
  'eligible_for_training':False,'training_exclusion_reason':'research batch too small; low area coverage; source/category validation incomplete'
 })
fields=list(rows[0]) if rows else []
out.write_text('',encoding='utf-8')
with out.open('w',newline='',encoding='utf-8-sig') as f:
 w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(rows)
meta={'source':str(src.relative_to(root)).replace('\\','/'),'output':str(out.relative_to(root)).replace('\\','/'),'input_lines':len(src.read_text(encoding='utf-8').splitlines()),'malformed_lines':malformed,'unique_records':len(rows),'types':{},'training_eligible':0,'trusted_dataset_changed':False,'final_holdout_used':False,'normalization_policy':'PII-minimized fields, listed rent preserved, commission separate, duplicate block_hash removal'}
from collections import Counter
meta['types']=dict(Counter(r['property_type_research'] for r in rows))
meta_out.write_text(json.dumps(meta,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(meta,ensure_ascii=False))
