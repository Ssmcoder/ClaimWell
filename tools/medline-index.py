"""Import English health-topic titles, aliases and canonical links from NLM XML.
Usage: python tools/medline-index.py PATH_TO_mplus_topics.xml
The curated index contains no submitted messages or patient data.
"""
import sys,json,re,datetime
from pathlib import Path
from xml.etree import ElementTree as ET
root=ET.parse(sys.argv[1]).getroot()
date=datetime.datetime.strptime(root.attrib['date-generated'].split()[0],'%m/%d/%Y').date().isoformat()
topics=[]
for entry in root.findall('health-topic'):
    if entry.get('language')!='English':continue
    url=entry.get('url','')
    if not re.fullmatch(r'https://medlineplus\.gov/[a-z0-9\-]+\.html',url):continue
    aliases=[a.text.strip() for a in entry.findall('also-called')+entry.findall('see-reference') if a.text and len(a.text)<60][:6]
    topics.append([entry.attrib['title'],url,*dict.fromkeys(aliases)])
assert 900<len(topics)<4000
print(date,len(topics),sum(len(row)-2 for row in topics))
p=Path('public/semantic')
p.mkdir(exist_ok=True)
(p/'topics.json').write_text(json.dumps({'date':date,'source':'https://medlineplus.gov/xml.html','topics':topics},ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
