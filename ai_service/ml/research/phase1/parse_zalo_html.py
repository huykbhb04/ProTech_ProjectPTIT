"""PII-minimized parser for local Zalo HTML exports; research-only."""
from __future__ import annotations
import hashlib,json,re
from pathlib import Path
from bs4 import BeautifulSoup
from collections import Counter
ROOT=Path(r'D:\DA\ProTech_ProjectPTIT-hieu\ai_service'); DATA=Path(r'D:\data'); OUT=ROOT/'ml/data/research/phase1/zalo_parsed.jsonl'; META=ROOT/'ml/data/research/phase1/zalo_parsed_meta.json'
DISTRICTS=['Cầu Giấy','Đống Đa','Thanh Xuân','Nam Từ Liêm','Bắc Từ Liêm','Ba Đình','Hai Bà Trưng','Hoàng Mai','Hà Đông','Tây Hồ','Long Biên','Hoàn Kiếm','Gia Lâm','Hoài Đức','Thanh Trì','Đông Anh']
def norm(s):return re.sub(r'\s+',' ',s or '').strip()
def district(s):
 for d in DISTRICTS:
  if re.search(r'\b'+re.escape(d)+r'\b',s,re.I):return d
 return None
def price(s):
 m=re.search(r'Giá\s*:\s*([\d,.]+)\s*(?:tr|triệu)',s,re.I)
 if not m:return None
 try:
  v=float(m.group(1).replace(',','.'))*1_000_000; return int(v) if 500000<=v<=80000000 else None
 except:return None
def commission(s):
 m=re.search(r'(\d{1,3})\s*%\s*[-–]\s*(\d+\s*(?:năm|tháng))',s,re.I); return (int(m.group(1)),m.group(2),'observed') if m else (None,None,'unknown')
def area(s):
 m=re.search(r'(?:Dạng phòng[^\n]{0,120}?[-–]\s*|Diện tích\s*:?\s*)(\d+(?:[,.]\d+)?)\s*m?(?:2|²)?',s,re.I)
 try:
  v=float(m.group(1).replace(',','.')); return round(v,1) if m and 8<=v<=350 else None
 except:return None
def layout(s):
 f=s.lower()
 if re.search(r'3\s*(ngủ|pn)|3n1k',f):return '3n1k'
 if re.search(r'2\s*(ngủ|pn)|2n1k',f):return '2n1k'
 if re.search(r'1\s*(ngủ|pn)|1n1k|1k1n|1 ngủ 1 bếp',f):return '1n1k'
 if 'studio' in f and ('gác' in f or 'duplex' in f):return 'compact_loft'
 if 'studio' in f or 'khép kín' in f:return 'studio_enclosed'
 return 'unknown'
def classify(s):
 f=s.lower(); ev=[]
 if re.search(r'ccmn|chung cư mini|căn hộ mini|tòa\s+[a-z0-9]+|thang máy',f):ev.append('building_or_category')
 if re.search(r'wc riêng|bếp|1n1k|2n1k|3n1k|studio|gác',f):ev.append('unit_structure')
 if len(ev)>=2:return 'mini_apartment',ev
 if re.search(r'phòng trọ|phòng cho thuê|dạng phòng',f):return 'room',ev
 return 'uncertain',ev
def main():
 rows=[]; malformed=0; blocks=0
 for p in sorted(DATA.glob('*.html')):
  soup=BeautifulSoup(p.read_text(encoding='utf-8',errors='ignore'),'html.parser')
  for block in soup.select('div.text-message__container'):
   blocks+=1; raw=norm(block.get_text(' ',strip=True)); pr=price(raw); ad=re.search(r'Địa chỉ\s*:\s*(.*?)(?:\s+-\s*Quận\s*:|\s+Quận\s*:)',raw,re.I); addr=norm(ad.group(1)) if ad else None; d=district(raw); typ,ev=classify(raw); pct,period,pstate=commission(raw)
   if not pr or not addr or not d:continue
   safe=raw
   safe=re.sub(r'(?i)(0?\d[\d .-]{8,}\d)','[REDACTED_PHONE]',safe)
   rows.append({'source_name':'zalo_export','source_file':p.name,'block_hash':hashlib.sha256(raw.encode()).hexdigest(),'price_vnd':pr,'commission_pct':pct,'commission_period':period,'commission_state':pstate,'area_m2':area(raw),'address_observed':addr,'district_observed':d,'property_type_research':typ,'classification_evidence':'|'.join(ev),'unit_layout_type':layout(raw),'privacy_redacted':True,'parser_version':'zalo_html_block_2'})
 OUT.parent.mkdir(parents=True,exist_ok=True); OUT.write_text('\n'.join(json.dumps(x,ensure_ascii=False) for x in rows),encoding='utf-8'); meta={'html_files':len(list(DATA.glob('*.html'))),'blocks_seen':blocks,'records_valid':len(rows),'type_counts':dict(Counter(x['property_type_research'] for x in rows)),'unique_block_hashes':len({x['block_hash'] for x in rows}),'privacy_redacted':True,'price_policy':'listed_price_kept; commission stored separately; no commission adjustment','trusted_dataset_changed':False,'final_holdout_used':False}; META.write_text(json.dumps(meta,ensure_ascii=False,indent=2),encoding='utf-8'); print(json.dumps(meta,ensure_ascii=False))
if __name__=='__main__':main()
