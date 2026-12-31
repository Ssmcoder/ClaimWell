"""Read-only research adapters and bounded public HTTPS imports."""
import asyncio, time, html, os, re, socket, ssl, http.client, ipaddress
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit, urlencode, quote, unquote, urljoin, parse_qsl
import httpx
from bs4 import BeautifulSoup
from .policy import CAT, redact

DNS = ThreadPoolExecutor(max_workers=8)
IMAGE_TYPES = {'image/png', 'image/jpeg', 'image/webp'}


def public_ip(value):
    ip = ipaddress.ip_address(value)
    if ip.version == 6:
        if ip.ipv4_mapped:
            return public_ip(ip.ipv4_mapped)
        if ip.sixtofour or ip.teredo or ip.is_site_local or ip.is_reserved:
            return False
    return ip.is_global and not ip.is_multicast and not ip.is_unspecified


def article_parts(url):
    if not isinstance(url, str) or len(url) > 4096 or re.search(r'[\x00-\x20\x7f\\]', url):
        raise ValueError('Invalid address')
    u = urlsplit(url)
    if (u.scheme != 'https' or not u.hostname or u.username is not None
            or u.port not in (None, 443) or '%' in u.netloc or '..' in unquote(u.path).split('/')):
        raise ValueError('Public HTTPS only')
    host = u.hostname.encode('idna').decode('ascii').rstrip('.')
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        if ('.' not in host or host.endswith(('.local', '.localhost', '.internal'))
                or not re.fullmatch(r'[a-z0-9.-]+', host) or host.rsplit('.', 1)[1].isdigit()):
            raise ValueError('Invalid hostname')
    else:
        if not public_ip(ip):
            raise ValueError('Restricted address')
    if any(k.lower() in {'token', 'access_token', 'signature', 'x-amz-signature', 'password', 'api_key'}
           for k, _ in parse_qsl(u.query, keep_blank_values=True)):
        raise ValueError('Private link')
    path = quote(u.path or '/', safe="/:@!$&'()*+,;=-._~%")
    if u.query:
        path += '?' + quote(u.query, safe="/?:@!$&'()*+,;=-._~%")
    return host, path


def image_type(data):
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'image/png'
    if data.startswith(b'\xff\xd8\xff'):
        return 'image/jpeg'
    if data.startswith(b'RIFF') and data[8:12] == b'WEBP':
        return 'image/webp'
    raise ValueError('Unsupported image')


def _remaining(deadline):
    seconds = deadline - time.monotonic()
    if seconds <= 0:
        raise TimeoutError()
    return min(6, seconds)


def _hop(host, path, deadline, image):
    resolved = DNS.submit(socket.getaddrinfo, host, 443, type=socket.SOCK_STREAM)
    addresses = {r[4][0] for r in resolved.result(timeout=_remaining(deadline))}
    if not addresses or not all(public_ip(ip) for ip in addresses):
        raise ValueError('Restricted address')
    allowed = IMAGE_TYPES if image else {'text/html', 'application/xhtml+xml', 'text/plain'}
    limit = 3_000_000 if image else 1_000_000
    for ip in sorted(addresses, key=lambda ip: (ipaddress.ip_address(ip).version, ip)):
        conn = http.client.HTTPSConnection(host, 443, timeout=_remaining(deadline))
        raw = None
        try:
            # Pin the validated address while checking the original host's TLS certificate.
            raw = socket.create_connection((ip, 443), timeout=min(4, _remaining(deadline)))
            sock = ssl.create_default_context().wrap_socket(raw, server_hostname=host)
            conn.sock = sock
            sock.settimeout(_remaining(deadline))
            conn.request('GET', path, headers={'Accept': ', '.join(sorted(allowed)),
                         'Accept-Encoding': 'identity', 'User-Agent': 'ClaimWell/0.2 public reader'})
            res = conn.getresponse()
            if res.status in (301, 302, 303, 307, 308):
                location = res.getheader('Location')
                if not location or re.search(r'[\x00-\x1f\\]', location):
                    raise ValueError('Invalid redirect')
                return location, None, None
            mime = res.headers.get_content_type()
            if (res.status != 200 or mime not in allowed or res.getheader('Content-Encoding', 'identity') != 'identity'
                    or int(res.headers.get('Content-Length', '0')) > limit):
                raise ValueError('Unavailable')
            buf = bytearray()
            while len(buf) <= limit:
                remaining = _remaining(deadline)
                if sock.fileno() != -1:
                    sock.settimeout(remaining)
                size = min(65536, limit + 1 - len(buf))
                # A single buffered read may wait indefinitely for a slow sender.
                chunk = res.read1(size)
                if not chunk:
                    break
                buf.extend(chunk)
            if len(buf) > limit or not buf or (image and image_type(buf) != mime):
                raise ValueError('Invalid file')
            return None, mime, bytes(buf)
        except (OSError, http.client.HTTPException):
            continue
        finally:
            conn.close()
            if raw is not None:
                raw.close()
    raise ValueError('Unavailable')


def fetch_public(url, image=False):
    deadline = time.monotonic() + 9
    for hop in range(4):
        host, path = article_parts(url)
        location, mime, data = _hop(host, path, deadline, image)
        if not location:
            return url, mime, data
        if hop == 3:
            raise ValueError('Too many redirects')
        url = urljoin(url, location)


def read_article(url):
    final, mime, buf = fetch_public(url)
    if mime == 'text/plain':
        text = buf.decode('utf-8', 'replace').strip()
    else:
        doc = BeautifulSoup(buf, 'html.parser')
        for part in doc.select('script, style, noscript, footer, header, nav, aside, [hidden], iframe, svg'):
            part.decompose()
        root = doc.find('article') or doc.find('main') or doc
        if root.select_one('input[type="password" i]'):
            raise ValueError('Login required')
        for form in root.select('form'):
            form.decompose()
        text = root.get_text(' ', strip=True)
    if not text or len(text) > 16000 or re.search(r'(?i)enable javascript and cookies|verify you are human|sign in to (?:continue|read)', text):
        raise ValueError('Paste a public passage')
    return final, text


def article(url):
    return redact(read_article(url)[1])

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
