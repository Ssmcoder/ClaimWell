"""Read-only literature search. Receives confirmed terms, never entire submissions.
No persistence. No generative model supplies bibliographic fields.
"""
import datetime as dt, re, html, json, urllib.request as request, urllib.parse as parse
from concurrent.futures import ThreadPoolExecutor, as_completed
import threading,time,os
from .reading import findings
from collections import deque, OrderedDict
from pathlib import Path
import hashlib, secrets, ipaddress
import xml.etree.ElementTree as ET

EUTILS='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'
PMC='https://www.ebi.ac.uk/europepmc/webservices/rest/search'
_rate_lock=threading.Lock()
_ncbi_lock=threading.Lock()
last=0
jobs=OrderedDict()
salt=secrets.token_bytes(24)
def stamp():return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
RULES=json.loads(Path(__file__).with_name('terms.json').read_text(encoding='utf8'))
def normalize_terms(value):
    if not isinstance(value,str):raise ValueError()
    s=' '.join(value.split())
    if (not re.fullmatch(RULES['pattern'],s) or len(s.split())>RULES['maxWords']
            or any(re.search(RULES[k],s,re.I) for k in ('blocked','titles'))):
        raise ValueError()
    terms=' '.join(w for w in s.split() if w.lower() not in RULES['omit'])
    if len(terms)<2 or not re.fullmatch(RULES['pattern'],terms) or re.search(RULES['titles'],terms,re.I):
        raise ValueError()
    return terms

def allow(client='local'):
    try:
        addr=ipaddress.ip_address(client.strip())
        ident=addr.packed[:8] if addr.version==6 else addr.packed
    except (ValueError,AttributeError):
        ident=b'local'
    token=hashlib.blake2b(ident,key=salt,digest_size=16).digest()
    t=time.monotonic()
    with _rate_lock:
        recent=jobs.setdefault(token,deque())
        jobs.move_to_end(token)
        if len(jobs)>4096:jobs.popitem(last=False)
        while recent and recent[0]<=t-60:recent.popleft()
        if len(recent)>=24:return False
        recent.append(t)
        return True
def clean(s,limit=440):
    return ' '.join(re.sub(r'<[^>]{1,400}>',' ',html.unescape(str(s or ''))).split())[:limit]
def _safe_origin(parts,host):
    return (parts.scheme=='https' and parts.hostname==host and parts.port in (None,443)
            and parts.username is None and parts.password is None)

class _SameHostRedirect(request.HTTPRedirectHandler):
    def __init__(self,host):
        self.host=host
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        parts=parse.urlsplit(newurl)
        if not _safe_origin(parts,self.host):
            raise ValueError('Blocked redirect')
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def fetch(base,params,xml=False):
    global last
    q=dict(params) if params else {}
    if base.startswith(EUTILS):
        q['tool']='claimwell'
        if os.getenv('NCBI_API_KEY'):q['api_key']=os.environ['NCBI_API_KEY']
        spacing=.12 if os.getenv('NCBI_API_KEY') else .39
        with _ncbi_lock:
            now=time.monotonic()
            wait=max(0,last+spacing-now)
            last=now+wait
        if wait>0:time.sleep(wait)
    url=base+('?'+parse.urlencode(q) if q else '')
    target=parse.urlsplit(base)
    if not target.hostname or not _safe_origin(target,target.hostname):raise ValueError()
    opener=request.build_opener(_SameHostRedirect(target.hostname))
    req=request.Request(url,headers={'User-Agent':'ClaimWell/0.2 research-reader','Accept':'application/xml' if xml else 'application/json'})
    with opener.open(req,timeout=7 if 'api.crossref.org' in base else 6 if base==PMC else (3 if 'pmcoa.cgi' in base or base==MEDLINE else 4)) as f:
        final=parse.urlsplit(f.geturl())
        if not _safe_origin(final,target.hostname):raise ValueError()
        data=f.read(4_000_001)
    if len(data)>4_000_000:raise ValueError()
    return ET.fromstring(data) if xml else json.loads(data)
def kind(types,title):
    labels=' '.join(types).casefold()
    alltext=labels+' '+title.casefold()
    if re.search(r'\b(?:retracted|retraction|withdrawn|correction|corrigendum|erratum|expression of concern|preprint)\b',alltext):return None
    if re.search(r'\b(?:protocol|in vitro|animal model|mice|rats)\b',title,re.I):return 'other'
    if re.search('systematic review|meta.analysis',alltext):return 'review'
    if 'guideline' in labels:return 'guideline'
    if re.search(r'randomi[sz]ed (?:controlled )?trial',alltext):return 'trial'
    if re.search(r'cohort|case.control|observational',alltext):return 'observational'
    return 'other'
def make(pmid,title,year,doi,journal,types,source,snippet='',license=''):
    pmid=str(pmid or '')
    title=clean(title)
    study=kind(types,title)
    doi=str(doi or '').lower()
    if not re.fullmatch(r'[1-9][0-9]{0,8}',pmid) or not title or not study:return
    return {'pmid':pmid,'title':title,'year':year if re.fullmatch(r'\d{4}',str(year)) else '',
      'doi':doi if re.fullmatch(r'10\.\d{4,9}/[-._;()/:a-z0-9]+',doi) else '',
      'url':'https://pubmed.ncbi.nlm.nih.gov/'+pmid+'/','journal':clean(journal,120),'type':study,
      'providers':[source],'passage':snippet,'license':license}
def pm(q):
    # Fetch original PubMed records by returned ID, including indexed corrections and publication types.
    query='('+q+') AND (systematic[sb] OR practice guideline[pt] OR randomized controlled trial[pt]) NOT retracted publication[pt]'
    def search(term,order='relevance'):return fetch(EUTILS+'esearch.fcgi',{'db':'pubmed','term':term,'sort':order,'retmax':12,'retmode':'json'})['esearchresult']['idlist']
    ids=search(query)
    if ids:
        try:ids=list(dict.fromkeys(ids+search(query,'pub date')))
        except (TimeoutError,request.URLError,KeyError,ValueError):pass
    else:ids=search(q+' NOT retracted publication[pt]','pub date')
    if not ids:return []
    data=fetch(EUTILS+'efetch.fcgi',{'db':'pubmed','retmode':'xml','id':','.join(ids)},True)
    result=[]
    for node in data.findall('./PubmedArticle'):
        mid=node.findtext('MedlineCitation/PMID')
        notices={x.get('RefType') for x in node.findall('.//CommentsCorrections')}
        flagged=notices.intersection({'RetractionIn','RetractionOf','ExpressionOfConcernIn','ExpressionOfConcernFor','UpdateIn'})
        if mid not in ids:continue
        if flagged:
            result.append({'excluded':mid})
            continue
        a=node.find('MedlineCitation/Article')
        if a is None or a.find('ArticleTitle') is None:continue
        medline_year=re.search(r'\b((?:19|20)\d{2})\b',a.findtext('Journal/JournalIssue/PubDate/MedlineDate') or '')
        pub_year=a.findtext('Journal/JournalIssue/PubDate/Year') or a.findtext('ArticleDate/Year') or (medline_year.group(1) if medline_year else '')
        item=make(mid,''.join(a.find('ArticleTitle').itertext()),pub_year,node.findtext('.//ArticleId[@IdType="doi"]'),a.findtext('Journal/Title'),[x.text or '' for x in a.findall('.//PublicationType')],'PubMed')
        if item:
            if 'ErratumIn' in notices:item['corrected']=True
            parts=a.findall('Abstract/AbstractText')
            body=clean(' '.join(''.join(x.itertext()) for x in parts),18000)
            item['inspected']=bool(body)
            item['_abstract']=body
            item['signals']=findings(body,item['title'],q)
            item['lead']=clean(a.findtext('AuthorList/Author/LastName'),65)
            pmcid=node.findtext('.//ArticleId[@IdType="pmc"]','')
            if re.fullmatch('PMC[1-9][0-9]{1,9}',pmcid):
                item['pmcid']=pmcid
                authors=[(x.findtext('LastName') or x.findtext('CollectiveName') or '')+' '+x.findtext('Initials','') for x in a.findall('AuthorList/Author')]
                item['author']=clean(', '.join(authors),260)
            result.append(item)
        else:result.append({'excluded':mid})
    return result
def extract(abstract,q):
    """Prefer a result to background, trial registration or an appeal for future work."""
    words={w.rstrip('s') for w in re.findall('[a-z]{3,}',q.lower())}
    choices=[]
    for i,part in enumerate(re.split(r'(?<=[.!?])\s+(?=[A-Z])',abstract)):
        part=re.sub(r'^(?:Results?|Conclusions?|Findings|Interpretation)\s*:?\s+','',part)
        if not 48<=len(part)<=390 or not part.endswith(('.','!')):continue
        if re.search(r'investigated|we propose|suggested that|have been performed|our aim|study aimed|background|registration|copyright|prospero|clinicaltrials|trial number|further (?:studies|research)|future (?:studies|research)|more (?:studies|research)|we aimed|objective|methods?:|protocol|are needed|will be|systematic review registration',part,re.I):continue
        overlap=len(words.intersection(w.rstrip('s') for w in re.findall('[a-z]{3,}',part.lower())))
        result=bool(re.search(r'\b(?:reduc\w*|increas\w*|show\w*|associated|decreas\w*|improv\w*|significant\w*|differ\w*|outcomes?|risk|effective\w*|prevent\w*|evidence|uncertain\w*|inconclusive|effect\w*)\b',part,re.I))
        if not result or not overlap:continue
        choices.append((min(overlap,2),i,part))
    return max(choices)[2] if choices else ''

def europe(q):
    # Require MED identifiers. Limit text processing to the specified open licenses.
    def search(term):
        return fetch(PMC,{'query':'TITLE_ABS:('+term+') AND SRC:MED AND HAS_ABSTRACT:Y AND OPEN_ACCESS:Y','format':'json','pageSize':18,'resultType':'core'})['resultList']['result']
    rows=search(q)
    result=[]
    for x in rows:
        if x.get('source')!='MED' or x.get('isOpenAccess')!='Y':continue
        if re.search(r'retract|correction|expression of concern|withdraw',str(x.get('commentCorrectionList') or '')+' '+str(x.get('title','')),re.I):
            result.append({'excluded':x.get('pmid') or x.get('id')})
            continue
        license=(x.get('license') or '').strip().lower()
        snippet=''
        if license in ('cc by','cc0','cc by 4.0','cc by 3.0','cc zero'):
            abstract=clean(x.get('abstractText'),9000)
            snippet=extract(abstract,q)
        r=make(x.get('pmid') or x.get('id'),x.get('title'),x.get('pubYear'),x.get('doi'),x.get('journalTitle') or (x.get('journalInfo') or {}).get('journal',{}).get('title'),(x.get('pubTypeList') or {}).get('pubType',[]),'Europe PMC',snippet,license if snippet else '')
        if r:
            if snippet:
                r['signals']=findings(abstract,r['title'],q)
                r['inspected']=True
            r['author']=clean(x.get('authorString'),190)
            result.append(r)
    return result
def pubmed_open(item,q):
    """Read only a matching public BioC record with a permissive, explicit license."""
    mid=item.get('pmcid','')
    if not re.fullmatch(r'PMC[1-9][0-9]{1,9}',mid):return False
    data=fetch('https://www.ncbi.nlm.nih.gov/research/bionlp/RESTful/pmcoa.cgi/BioC_json/'+mid+'/unicode',{})
    doc=data[0]['documents'][0]
    info=doc['passages'][0]['infons']
    license=doc['infons'].get('license','').strip().lower()
    if license not in ('cc by','cc0','cc by 4.0','cc by 3.0','cc zero'):return False
    if doc['id']!=mid or info.get('article-id_pmid')!=item['pmid'] or info.get('article-id_pmc')!=mid:return False
    if item['doi'] and info.get('article-id_doi','').lower()!=item['doi']:return False
    if not item.get('author'):return False
    parts=[p['text'] for p in doc['passages'] if p['infons'].get('section_type')=='ABSTRACT' and p['infons'].get('type') in ('abstract','paragraph')]
    passage=extract(clean(' '.join(parts),9000),q)
    if not passage:return False
    item['inspected']=True
    item['signals']=findings(clean(' '.join(parts),9000),item['title'],q)
    item.update({'passage':passage,'license':license,'sourcePmc':True})
    item['providers'].append('PubMed Central')
    return True

def merge(rows):
    unique={};seen={}
    corrected_ids=set()
    corrected_dois=set()
    for r in rows:
        if not r:continue
        if r.get('corrected'):
            corrected_ids.add(r['pmid'])
            if r['doi']:corrected_dois.add(r['doi'])
        key=seen.get(r['doi'],r['pmid']) if r['doi'] else r['pmid']
        if key not in unique:
            unique[key]=r
            if r['doi']:seen[r['doi']]=key
        elif unique[key]['pmid']==r['pmid']:
            # Only merge records referring to the same PMID and bibliographic title.
            e=unique[key]
            if re.sub(r'\W','',r['title'].lower())!=re.sub(r'\W','',e['title'].lower()):continue
            if e['doi'] and r['doi'] and e['doi']!=r['doi']:continue
            e['providers']=sorted(set(e['providers']+r['providers']))
            for k in ['license','passage','author','doi','year','journal','pmcid','inspected','signals','lead','_abstract']:
                if not e.get(k) and r.get(k):e[k]=r[k]
    # Keep corrected papers visible as leads only. An old abstract must
    # never decide a claim, even if it was also indexed by Europe PMC.
    for row in unique.values():
        if row['pmid'] in corrected_ids or row['doi'] in corrected_dois:
            row.pop('_abstract',None)
            row.update(corrected=True,signals=[],inspected=False,passage='')
    return list(unique.values())

MEDLINE='https://wsearch.nlm.nih.gov/ws/query'
def medline(q):
    """Official MedlinePlus.gov topic feed. Never trust a publisher URL supplied by a reader."""
    def search(term):
        return fetch(MEDLINE,{'db':'healthTopics','term':term,'retmax':5,'rettype':'brief','tool':'ClaimWell'},True)
    tree=search(q)
    if tree.find('./list/document') is None and len(q.split())>1:
        tree=search(' OR '.join(w for w in q.split() if len(w)>2)[:128] or q)
    terms={w.rstrip('s') for w in re.findall('[a-z]{3,}',q.lower()) if w not in ('common','high','low','daily','intake','study','effect','prevention','risk')}
    if not terms:return []
    concepts={'hypertension':'blood pressure','sodium':'salt','hypertensive':'blood pressure','nausea':'nauseous','cancer':'tumor','flu':'influenza'}
    def overlap_of(s):
        words=set(re.findall(r'[a-z0-9]+',s.lower()))
        roots={w.rstrip('s') for w in words}
        return {w for w in terms if w in roots or (w in concepts and concepts[w] in s.lower())}
    # Do not count "blood pressure" as two independent matches, or let a single
    # matched entity stand in for a complete exposure/outcome relationship.
    def covers(sentence):
        covered=overlap_of(sentence)
        if 'hypertension' in covered:covered.update(('blood','pressure'))
        if not terms.issubset(covered):return False
        nutrient=re.search(r'\bvitamin\s+[a-z]\d*\b',q,re.I)
        if nutrient and not re.search(r'\b'+re.escape(nutrient[0])+r'\b',sentence,re.I):return False
        return True
    seen=set();results=[]
    for row in tree.findall('./list/document'):
        url=row.get('url','')
        if url in seen or not re.fullmatch(r'https://medlineplus\.gov/[a-z0-9-]+\.html',url):continue
        fields={el.get('name','').lower():''.join(el.itertext()) for el in row.findall('content')}
        title=clean(fields.get('title'),160)
        if not title:continue
        # Avoid clipping negatives or splitting sentences at HTML emphasis boundaries.
        body=clean(re.sub(r'</?(?:span|b|strong|em|a|i)\b[^>]*>','',fields.get('fullsummary',''),flags=re.I),24000)
        options=[]
        for s in re.split(r'(?<=[.!?])\s+(?=[A-Z])',body):
            if not 50<=len(s)<=320 or not s.endswith('.') or '?' in s or re.search(r'\b(?:you|call|should|must|dial|emergency|911|dose|mg|take|avoid|stop|he|she|it|they|these|this|those)\b',s,re.I):continue
            overlap=overlap_of(s)
            if re.match(r'(?i)^(?:lift|drink|eat|do|make|use|have|try|get|follow|keep|cut|choose|exercise|talk|seek|limit|call|start)\b',s):continue
            if overlap and covers(s):options.append((len(overlap),s))
        joined=overlap_of(title)
        score,excerpt=max(options,default=(0,''))
        if not joined and score<2:continue
        if not covers(excerpt):excerpt=''
        results.append({'title':title,'url':url,'passage':excerpt,'overlap':score})
        seen.add(url)
    return sorted(results,key=lambda r:-r['overlap'])[:3]

def live(terms, *, internal=False):
    q=normalize_terms(terms)
    from . import sources
    status={};rows=[];failures={};guidance=[];extra=[]
    with ThreadPoolExecutor(max_workers=8) as pool:
        jobs={pool.submit(pm,q):'PubMed',pool.submit(europe,q):'Europe PMC',pool.submit(medline,q):'MedlinePlus'}
        jobs.update({pool.submit(sources.references,name,q):name for name in sources.BASE})
        jobs[pool.submit(sources.ccras,q)]='CCRAS · JRAS'
        for j in as_completed(jobs):
            name=jobs[j]
            try:
                items=[r for r in j.result() if r]
                if name in sources.BASE or name=='CCRAS · JRAS':
                    extra.extend(items)
                    status[name]='snapshot' if any(x.get('snapshot') for x in items) else ('ok' if items else 'empty')
                    continue
                if name=='MedlinePlus':
                    guidance=items
                    status[name]='ok' if items else 'empty'
                    continue
                status[name]='ok' if any('pmid' in r for r in items) else 'empty'
                rows.extend(items)
            except Exception as exc:
                status[name]='unavailable'
                failures[name]=type(exc).__name__ if not isinstance(exc,request.URLError) else type(exc.reason).__name__
                if hasattr(exc,'code'):failures[name]='http-'+str(exc.code)
                if name=='CCRAS · JRAS':
                    try:
                        backup=sources.journal_backup(q)
                        if backup:
                            extra.extend(backup)
                            status[name]='snapshot'
                    except (OSError,ValueError,KeyError,TypeError):pass
    # Apply warning flags across both feeds before merging.
    excluded={r['excluded'] for r in rows if 'excluded' in r}
    records=merge([r for r in rows if 'excluded' not in r and r['pmid'] not in excluded])
    if not internal:
        for record in records:record.pop("_abstract", None)
    # A provider outage must not transform into a negative verdict.
    candidates=[r for r in records if r.get('pmcid') and not r.get('corrected') and not r['passage']][:2]
    if not internal and candidates and sum(bool(r['passage']) for r in records)<3:
        found=0
        for i,r in enumerate(candidates):
            if i:time.sleep(.38)
            try:found+=int(pubmed_open(r,q))
            except (TimeoutError,request.URLError):break
            except (KeyError,ValueError,TypeError,IndexError):continue
        if found:status['PubMed Central']='ok'
    for row in guidance:
        if row.get('passage'):
            relation=findings(row['passage'],row['title'],q)
            if relation:row['signals']=relation
    words={w.lower().rstrip('s') for w in q.split() if len(w)>1}
    def rank(r):
        hits=len(words.intersection(w.rstrip('s') for w in re.findall(r'[a-z0-9-]+',r['title'].lower())))
        weight={'guideline':3,'review':3,'trial':2,'observational':1,'other':0}[r['type']]
        return hits*2+weight+int(bool(r.get("signals")))*3,r['year'] or '',r['pmid']
    return {'checked':stamp(),'providers':status,'failures':failures,'guidance':guidance,'references':sorted(extra,key=lambda r:r['source']),'records':sorted(records,key=rank,reverse=True)}
