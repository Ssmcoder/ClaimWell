"""Official directories, CCRAS via Crossref and public health web references."""
import html, re, time, threading
from pathlib import Path
import json
from datetime import date
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen
from bs4 import BeautifulSoup
from .reading import findings
from .live import clean,fetch,kind

BASE={
    'ICMR workflows':'https://www.icmr.gov.in/standard-treatment-workflows-stws',
    'ICMR guidelines':'https://www.icmr.gov.in/guidelines',
    'WHO':'https://www.who.int/health-topics',
    'NCCIH':'https://www.nccih.nih.gov/health/herbsataglance',
}
directory_cache={}
locks={key:threading.Lock() for key in BASE}
def page(url):
    req=Request(url,headers={'User-Agent':'ClaimWell/1.0 public health references'})
    with urlopen(req,timeout=4) as res:
        if urlsplit(res.url).hostname!=urlsplit(url).hostname or not res.url.startswith('https://'):raise ValueError()
        doc=res.read(1200001)
    if len(doc)>1200000:raise ValueError()
    return BeautifulSoup(doc,'html.parser')

def parse_list(name,doc):
    host=BASE[name]
    entries={}
    if name.startswith('ICMR'):
        for row in doc.select('tr'):
            fields=row.find_all('td')
            a=row.select_one('a[href]')
            if len(fields)<2 or not a:continue
            link=urljoin(host,a['href'])
            if not re.fullmatch(r'https://www\.icmr\.gov\.in/icmrobject/[-%()a-zA-Z0-9 _./]+\.pdf',link,re.I):continue
            entries[link]=clean(fields[1].get_text(' '),190)
    else:
        for a in doc.select('a[href]'):
            link=urljoin(host,a['href']).rstrip('/')
            if not re.fullmatch(r'https://www\.(?:who\.int/health-topics|nccih\.nih\.gov/health)/[a-z0-9-]+',link):continue
            title=clean(a.get_text(' '),140)
            if len(title)>2:entries[link]=title
    return entries

def directory(name):
    with locks[name]:
        hit=directory_cache.get(name)
        if hit and time.monotonic()-hit[0]<21600:return hit[1]
        entries=parse_list(name,page(BASE[name]))
        if len(entries)<10:raise ValueError()
        directory_cache[name]=(time.monotonic(),entries)
        return entries

def roots(q):
    ignore={'health','disease','diseases','medical','therapy','treatment','care','help','adult','blood','pressure','risk','guidelines','type','physical','effect','water','leaf','juice','high','low','common','medicine','fever','syndrome','food','research','use','prevention','clinical','study','management'}
    q=re.sub(r'\b(?:bitter melon|bitter gourd)\b','momordica',q,flags=re.I)
    terms={w.rstrip('s') for w in re.findall('[a-z]{3,}',q.lower()) if w not in ignore}
    for pattern,extra in [('blood pressure','hypertension'),('blood sugar','diabete'),('sugar','diabete'),('dengue','dengue'),('curcumin','turmeric'),('momordica','karela'),('sodium','salt'),('withania','ashwagandha'),('diarrhea','diarrhoea')]:
        if pattern in q.lower():terms.add(extra)
    return terms

def references(name,q):
    terms=roots(q)
    if not terms:return []
    matches=[]
    for link,title in directory(name).items():
        n=len(terms & roots(title))
        if n:matches.append((n,title,link))
    matches.sort(key=lambda r:(-r[0],len(r[1])))
    refs=[dict(title=title,url=link,source=name) for _,title,link in matches[:3]]
    # Inspect the most specific relevant official web page. Never use a title as evidence.
    if refs and name in ('WHO','NCCIH'):
        try:
            doc=page(refs[0]['url'])
            body=clean(' '.join(p.get_text(' ',strip=True) for p in doc.select('main p, main li, .sf-detail-body-wrapper p, .sf-detail-body-wrapper li, .sf_colsIn p')),56000)
            if len(body)>150:
                refs[0]['inspected']=True
                refs[0]['signals']=findings(body,refs[0]['title'],q)
        except Exception:pass
    return refs

def ccras(q):
    rows=fetch('https://api.crossref.org/journals/2581-9895/works',{'query.title':q,'rows':6,'select':'title,DOI,ISSN,published,abstract,update-to'})['message']['items']
    return journal_rows(q,rows)

def journal_backup(q):
    # Metadata only. Expire the snapshot rather than implying historical entries are current.
    data=json.loads(Path(__file__).with_name('jras.json').read_text(encoding='utf8'))
    age=(date.today()-date.fromisoformat(data['asof'])).days
    if not 0<=age<=90:return []
    items=journal_rows(q,data['items'])
    for item in items:
        item['source']+=' · '+data['asof']
        item['snapshot']=data['asof']
    return items

def journal_rows(q,rows):
    refs=[]
    terms=roots(q)
    for row in rows:
        if not {'2456-5601','2581-9895'}.intersection(row.get('ISSN',[])):continue
        title=clean(html.unescape((row.get('title') or [''])[0]))
        doi=row.get('DOI','').lower()
        if not re.fullmatch(r'10\.\d{4,9}/[-._;()/:a-z0-9]+',doi) or not kind([],title) or row.get('update-to') or row.get('updated-by'):continue
        if not terms&roots(title):continue
        if re.search(r'\b(?:protocol|in vitro|rats|mice|animal study|case report)\b',title,re.I):continue
        abstract=clean(row.get('abstract',''),15000)
        year=str((row.get('published') or {}).get('date-parts',[['']])[0][0])
        refs.append(dict(title=title,url='https://doi.org/'+doi,source='CCRAS · JRAS',year=year,inspected=bool(abstract),signals=findings(abstract,title,q)))
    return sorted(refs,key=lambda r:(len(terms & roots(r['title'])),r['year']),reverse=True)[:5]
