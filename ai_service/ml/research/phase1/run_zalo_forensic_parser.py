"""Forensic parser for exported Zalo HTML; PII-minimized research output."""
from __future__ import annotations
import csv,hashlib,json,re
from pathlib import Path
from collections import Counter
from bs4 import BeautifulSoup
ROOT=Path(r'D:\DA\ProTech_ProjectPTIT-hieu\ai_service'); DATA=Path(r'D:\data'); OUT=ROOT/'ml/data/research/phase1/zalo_forensic.csv'; META=ROOT/'ml/data/research/phase1/zalo_forensic_meta.json'
DISTRICTS=['Cầu Giấy','Đống Đa','Thanh Xuân','Nam Từ Liêm','Bắc Từ Liêm','Ba Đình','Hai Bà Trưng','Hoàng Mai','Hà Đông','Tây Hồ','Long Biên','Hoàn Kiếm','Gia Lâm','Hoài Đức','Thanh Trì','Đông Anh']
def clean(s):return re.sub(r'\s+',' ',s or '').strip()
def district(address):
 for d in DISTRICTS:
  if re.search(r'\b'+re.escape(d)+r'\b',address,re.I):return d
 return None
def field(raw,label,next_labels):
 pat=r'(?i)'+re.escape(label)+r'\s*:\s*(.*?)(?=\s+(?:'+ '|'.join(map(re.escape,next_labels))+r')\s*:|$)'
 m=re.search(pat,raw);return clean(m.group(1)) if m else None
def parse_price(s):
 m=re.search(r'(\d+(?:[,.]\d+)?)\s*(?:triệu|tr)',s or '',re.I)
 if not m:return None
 v=int(float(m.group(1).replace(',','.'))*1e6);return v if 5e5<=v<=8e7 else None
def parse_area(s):
 m=re.search(r'(\d+(?:[,.]\d+)?)\s*m(?:2|²)?',s or '',re.I)
 if not m:return None
 v=float(m.group(1).replace(',','.'));return round(v,1) if 8<=v<=350 else None
def layout(s):
 f=(s or '').lower()
 if re.search(r'3\s*(ngủ|pn)|3n1k|3\s*ngủ\s*1\s*khách',f):return '3n1k'
 if re.search(r'2\s*(ngủ|pn)|2n1k|2\s*ngủ\s*1\s*khách|2n2k',f):return '2n1k_or_2n2k'
 if re.search(r'1\s*(ngủ|pn)|1n1k|1k1n|1\s*ngủ\s*1\s*bếp',f):return '1n1k'
 if re.search(r'studio|khép kín|khep kin',f):return 'studio_enclosed'
 if re.search(r'gác lửng|gác xép|duplex',f):return 'compact_loft'
 return 'unknown'
def classify(raw,address,layout_value):
 f=(raw+' '+(address or '')).lower(); ev=[]
 if re.search(r'ccmn|chung cư mini|căn hộ mini|chmn|ch mini',f):ev.append('explicit_mini')
 if re.search(r'thông tin tòa|tòa nhà|thang máy|dịch vụ chung|nhiều căn|nhiều phòng',f):ev.append('building_signal')
 if layout_value!='unknown':ev.append('unit_layout')
 if re.search(r'phòng trọ|phòng cho thuê|phòng đơn',f):ev.append('room_signal')
 if 'explicit_mini' in ev and len([x for x in ev if x in ('explicit_mini','building_signal','unit_layout')])>=2:return 'mini_apartment','|'.join(ev)
 if 'room_signal' in ev and 'explicit_mini' not in ev:return 'room','|'.join(ev)
 return 'uncertain','|'.join(ev)
def main():
 rows=[]; blocks=0
 for path in sorted(DATA.glob('*.html')):
  soup=BeautifulSoup(path.read_text(encoding='utf-8',errors='ignore'),'html.parser')
  for block in soup.select('div.text-message__container'):
   blocks+=1; raw=clean(block.get_text(' ',strip=True)); addr=field(raw,'Địa chỉ',['Quận','Giá','Dạng phòng','Thang','Nội thất','Dịch vụ','Lưu ý']); district_value=district(addr or ''); layout_value=layout(raw); typ,evidence=classify(raw,addr or '',layout_value); price_value=parse_price(field(raw,'Giá',['Dạng phòng','Địa chỉ','Thang','Nội thất','Dịch vụ','Lưu ý']) or ''); area_value=parse_area(field(raw,'Dạng phòng',['Thang','Nội thất','Dịch vụ','Lưu ý']) or ''); commission=re.search(r'(\d{1,3})\s*%\s*[-–]\s*(\d+\s*(?:năm|tháng))',raw,re.I)
   if not addr or not district_value or not price_value:continue
   rows.append({'source_file':path.name,'block_hash':hashlib.sha256(raw.encode()).hexdigest(),'address_observed':addr,'district_observed':district_value,'price_vnd':price_value,'area_m2':area_value,'property_type_research':typ,'classification_evidence':evidence,'unit_layout_type':layout_value,'commission_pct':int(commission.group(1)) if commission else None,'commission_period':commission.group(2) if commission else None,'commission_semantics':'unknown' if commission else None,'provenance':'observed_field_parser','privacy_redacted':True,'parser_version':'zalo_forensic_1'})
 OUT.parent.mkdir(parents=True,exist_ok=True); fields=list(rows[0]) if rows else []; with_file=OUT.open('w',newline='',encoding='utf-8-sig'); w=csv.DictWriter(with_file,fieldnames=fields);w.writeheader();w.writerows(rows);with_file.close(); meta={'html_files':len(list(DATA.glob('*.html'))),'blocks_seen':blocks,'records_valid':len(rows),'unique_blocks':len({r['block_hash'] for r in rows}),'types':dict(Counter(r['property_type_research'] for r in rows)),'layouts':dict(Counter(r['unit_layout_type'] for r in rows)),'districts':dict(Counter(r['district_observed'] for r in rows)),'area_coverage':sum(r['area_m2'] is not None for r in rows)/len(rows) if rows else 0,'trusted_changed':False,'final_holdout_used':False}; META.write_text(json.dumps(meta,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(meta,ensure_ascii=False))
if __name__=='__main__':main()
