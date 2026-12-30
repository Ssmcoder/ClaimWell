"""Read-only research adapters. No upload paths, arbitrary redirects or raw search strings."""
import asyncio, time, html, os, re, socket, ssl, http.client, ipaddress
from collections import OrderedDict
from urllib.parse import urlsplit, urlencode
import httpx
from bs4 import BeautifulSoup
from .policy import CAT, redact

HOSTS={'www.cdc.gov','www.who.int','www.nhs.uk','www.icmr.gov.in','www.nin.res.in','ods.od.nih.gov','www.nccih.nih.gov','www.cancer.gov','www.nhlbi.nih.gov','medlineplus.gov','www.cancerresearchuk.org'}
def article_parts(url):
    u=urlsplit(url.strip())
    if u.scheme!='https' or u.netloc not in HOSTS or u.query or u.fragment or '..' in u.path or not re.fullmatch(r'/[A-Za-z0-9./_-]{1,380}',u.path):
        raise ValueError('Use a public article address from the listed sites, without tracking or query parameters.')
    return u.hostname,u.path
def article(url):
    host,path=article_parts(url)
    ips=sorted({r[4][0] for r in socket.getaddrinfo(host,443,type=socket.SOCK_STREAM)},key=lambda ip:(ipaddress.ip_address(ip).version,ip))
    if not ips or any(not ipaddress.ip_address(ip).is_global or ipaddress.ip_address(ip).is_multicast for ip in ips):raise ValueError('Restricted address.')
    deadline=time.monotonic()+9
    last_err=None
    buf=None
    for ip in ips:
        remaining=deadline-time.monotonic()
        if remaining<=0:break
        raw=None
        conn=http.client.HTTPSConnection(host,443,timeout=min(6,remaining))
        try:
            raw=socket.create_connection((ip,443),timeout=min(4,remaining))
            conn.sock=ssl.create_default_context().wrap_socket(raw,server_hostname=host)
            conn.request('GET',path,headers={'Accept':'text/html','Accept-Encoding':'identity','User-Agent':'ClaimWell/0.1 public article reader'})
            res=conn.getresponse()
            if res.status!=200 or res.headers.get_content_type()!='text/html' or res.getheader('Content-Encoding','identity')!='identity':
                raise ValueError('This page is restricted, redirected or unavailable. Paste the article text.')
            buf=res.read(1_000_001)
            if len(buf)>1_000_000:raise ValueError('This article is too large. Paste the passage you want to check.')
            break
        except OSError as exc:
            last_err=exc
        finally:
            conn.close()
            if raw is not None:raw.close()
    if buf is None:raise ValueError('This page is restricted, redirected or unavailable. Paste the article text.') from last_err
    doc=BeautifulSoup(buf,'html.parser')
    for part in doc.select('script, style, noscript, footer, header, nav, aside, [hidden], iframe, form, svg'):part.decompose()
    root=doc.find('article') or doc.find('main') or doc
    text='\n'.join(p.get_text(' ',strip=True) for p in root.find_all(['p','li']) if len(p.get_text(strip=True))>30)
    if len(text)<50 or len(text)>16000:raise ValueError('Select a shorter passage on the source page and paste it.')
    return redact(text)

TOPICS={k:v['query'] for k,v in CAT.items()}
TOPICS.update({'diabetes':'type 2 diabetes remission supplements','fasting':'intermittent fasting safety','blood-pressure':'hypertension dietary sodium','pregnancy':'pregnancy dietary supplements','vaccines':'vaccination safety immunization','iron':'iron supplementation anemia','fever':'fever management','kidney':'kidney disease supplements safety','paracetamol':'acetaminophen','ibuprofen':'ibuprofen','aspirin':'aspirin','metformin':'metformin','vitamin-d':'vitamin D supplementation','nutrition':'nutrition dietary guidelines','mental-health':'mental health sleep','caffeine':'caffeine cardiovascular safety'})
DRUGS={'paracetamol','aspirin','metformin','ibuprofen'}
NCBI='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'
CACHE=OrderedDict()
LOCK=asyncio.Lock()
_ncbi_next=0.0
async def get(client,url,params):
    global _ncbi_next
    for attempt in range(2):
        if url.startswith(NCBI):
            async with LOCK:
                now=time.monotonic()
                wait=max(0.0,_ncbi_next-now)
                _ncbi_next=now+wait+0.36
            if wait>0:await asyncio.sleep(wait)
        r=await client.get(url,params=params)
        if r.status_code==404:return {}
        if r.status_code==429 or 500<=r.status_code<600:
            if not attempt:await asyncio.sleep(1.2);continue
        r.raise_for_status()
        if len(r.content)>3_000_000:raise ValueError('Large response')
        return r.json()
def clean(t):
    return html.unescape(re.sub('<[^>]+>','',str(t)))[:350]
def ref(name,title,url,date='',scope='Research lead'):
    if urlsplit(url).scheme!='https' or urlsplit(url).hostname not in {'pubmed.ncbi.nlm.nih.gov','europepmc.org','clinicaltrials.gov','dailymed.nlm.nih.gov','lhncbc.nlm.nih.gov','open.fda.gov','toolbox.google.com','www.accessdata.fda.gov'}:raise ValueError()
    return dict(name=name,title=clean(title),url=url,date=str(date)[:12],scope=scope)
async def query(client,src,key,custom=''):
    term=custom or TOPICS[key]
    if src=='PubMed':
        p={'db':'pubmed','retmode':'json','retmax':6,'sort':'relevance','tool':'claimwell'}
        if os.getenv('NCBI_API_KEY'):p['api_key']=os.environ['NCBI_API_KEY']
        ids=[]
        for q in [f'({term}) AND (systematic[sb] OR practice guideline[pt] OR randomized controlled trial[pt])',term]:
            ids=(await get(client,NCBI+'esearch.fcgi',{**p,'term':q+' NOT retracted publication[pt]'})).get('esearchresult',{}).get('idlist',[])
            if ids:break
        if not ids:return []
        data=(await get(client,NCBI+'esummary.fcgi',{**p,'id':','.join(ids)})).get('result',{})
        return [ref(src,data[i]['title'],'https://pubmed.ncbi.nlm.nih.gov/'+i+'/',data[i]['pubdate']) for i in ids if i.isdigit() and i in data and 'retract' not in str(data[i]).lower()][:4]
    if src=='Europe PMC':
        items=(await get(client,'https://www.ebi.ac.uk/europepmc/webservices/rest/search',{'query':term+' AND OPEN_ACCESS:Y','format':'json','pageSize':5})).get('resultList',{}).get('result',[])
        return [ref(src,s['title'],'https://europepmc.org/article/'+s['source']+'/'+s['id'],s.get('pubYear','')) for s in items if 'retract' not in str(s).lower() and re.fullmatch(r'[A-Z0-9]+',s['source']+s['id'])][:3]
    if src=='Trials':
        items=(await get(client,'https://clinicaltrials.gov/api/v2/studies',{'query.term':term,'pageSize':2,'fields':'NCTId,BriefTitle'})).get('studies',[])
        return [ref(src,x['briefTitle'],'https://clinicaltrials.gov/study/'+x['nctId'],scope='Registration only') for x in [s['protocolSection']['identificationModule'] for s in items]]
    if src=='Fact checks':
        items=(await get(client,'https://factchecktools.googleapis.com/v1alpha1/claims:search',{'query':term,'key':os.environ['FACT_CHECK_KEY'],'pageSize':3})).get('claims',[])
        return [ref(src,s['text'],'https://toolbox.google.com/factcheck/explorer/search/'+term.replace(' ','%20'),scope='Prior coverage only') for s in items]
    if key not in DRUGS:return []
    if src=='DailyMed':
        d=await get(client,'https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json',{'drug_name':term,'pagesize':3})
        return [ref(src,i['title'],'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid='+i['setid'],i['published_date'],'US label only') for i in d.get('data',[])]
    if src=='RxNorm':
        d=await get(client,'https://rxnav.nlm.nih.gov/REST/rxcui.json',{'name':term})
        return [ref(src,term+' · RxCUI '+str(i),'https://lhncbc.nlm.nih.gov/RxNav/APIs/',scope='US name mapping only') for i in d.get('idGroup',{}).get('rxnormId',[])]
    if src=='openFDA':
        d=await get(client,'https://api.fda.gov/drug/enforcement.json',{'search':'product_description:"'+term+'"','limit':3,'api_key':os.environ['OPENFDA_API_KEY']})
        return [ref(src,i['product_description'],'https://open.fda.gov/apis/drug/enforcement/',i['report_date'],'US recall lead · '+i['recall_number']) for i in d.get('results',[])]
    return []
async def research(key,custom=''):
    when=time.monotonic()
    for expired in [k for k,(at,_) in CACHE.items() if when-at>=900]:
        del CACHE[expired]
    if not custom and key in CACHE:
        CACHE.move_to_end(key)
        return CACHE[key][1]
    sources=['PubMed','Europe PMC','Trials']
    if key in DRUGS:
        sources.extend(['RxNorm','DailyMed'])
        if os.getenv('OPENFDA_API_KEY'):sources.append('openFDA')
    if os.getenv('FACT_CHECK_KEY'):sources.append('Fact checks')
    async with httpx.AsyncClient(timeout=12,trust_env=False,follow_redirects=False) as c:
        async def one(src):
            try:
                data=await asyncio.wait_for(query(c,src,key,custom),18)
                return {'provider':src,'status':'ok' if data else 'no match','items':data}
            except Exception:return {'provider':src,'status':'unavailable','items':[]}
        blocks=await asyncio.gather(*(one(src) for src in sources))
    if not custom and all(b['status']!='unavailable' for b in blocks):
        CACHE[key]=(time.monotonic(),blocks)
        CACHE.move_to_end(key)
        while len(CACHE)>64:CACHE.popitem(last=False)
    return blocks
