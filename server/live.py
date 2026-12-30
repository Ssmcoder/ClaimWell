"""Read-only literature search. Receives confirmed terms, never entire submissions.
No persistence. No generative model supplies bibliographic fields.
"""
import datetime as dt, re, html, json, urllib.request as request, urllib.parse as parse
from concurrent.futures import ThreadPoolExecutor, as_completed
import threading,time,os
from .reading import findings
from collections import deque, OrderedDict
import hashlib, secrets, ipaddress
import xml.etree.ElementTree as ET

EUTILS='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'
PMC='https://www.ebi.ac.uk/europepmc/webservices/rest/search'
lock=threading.Lock()
last=0
jobs=OrderedDict()
salt=secrets.token_bytes(24)
def stamp():return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
def normalize_terms(value):
    if not isinstance(value,str):raise ValueError()
    s=' '.join(value.strip().split())
    if not re.fullmatch(r'[A-Za-z][A-Za-z0-9 -]{1,93}',s) or len(s.split())>12 or re.search(r'\d{4}|\b(?:i|me|my|ours?|patient|name|address|phone|mobile|email|mr|dr|ms|mrs|street|called|zipcode|born|hospital|daughter|son|father|near|emergency|overdose|suicide|prescription|dosage|id|you|your|or|not)\b',s,re.I):raise ValueError()
    terms=[w for w in s.split() if w.lower() not in {'and','for','the','of','home','mother','school','a','an','at','to','with','in'}]
    if not terms or len(' '.join(terms))<2:raise ValueError()
    return ' '.join(terms)
def allow(client='local'):
    try:
        addr=ipaddress.ip_address(client.strip())
        ident=addr.packed[:8] if addr.version==6 else addr.packed
    except (ValueError,AttributeError):
        ident=b'local'
    token=hashlib.blake2b(ident,key=salt,digest_size=16).digest()
    t=time.monotonic()
    with lock:
        recent=jobs.setdefault(token,deque())
        jobs.move_to_end(token)
        if len(jobs)>4096:jobs.popitem(last=False)
        while recent and recent[0]<=t-60:recent.popleft()
        if len(recent)>=24:return False
        recent.append(t)
        return True
def clean(s,limit=440):
    return ' '.join(re.sub(r'<[^>]{1,400}>',' ',html.unescape(str(s or ''))).split())[:limit]
def fetch(base,params,xml=False):
    global last
    if base.startswith(EUTILS):
        params['tool']='claimwell'
        if os.getenv('NCBI_API_KEY'):params['api_key']=os.environ['NCBI_API_KEY']
        with lock:
            time.sleep(max(0,(.12 if os.getenv("NCBI_API_KEY") else .39)-(time.monotonic()-last)))
            last=time.monotonic()
    url=base+('?'+parse.urlencode(params) if params else '')
    req=request.Request(url,headers={'User-Agent':'ClaimWell/0.2 research-reader','Accept':'application/xml' if xml else 'application/json'})
    with request.urlopen(req,timeout=7 if 'api.crossref.org' in base else 6 if base==PMC else (3 if 'pmcoa.cgi' in base or base==MEDLINE else 4)) as f:
        if parse.urlsplit(f.geturl()).hostname!=parse.urlsplit(base).hostname:raise ValueError()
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
        flagged=any(x.get('RefType') in ['RetractionIn','RetractionOf','ExpressionOfConcernIn','ErratumIn','UpdateIn'] for x in node.findall('.//CommentsCorrections'))
        if mid not in ids:continue
        if flagged:
            result.append({'excluded':mid})
            continue
        a=node.find('MedlineCitation/Article')
        if a is None or a.find('ArticleTitle') is None:continue
        item=make(mid,''.join(a.find('ArticleTitle').itertext()),a.findtext('Journal/JournalIssue/PubDate/Year') or a.findtext('ArticleDate/Year'),node.findtext('.//ArticleId[@IdType="doi"]'),a.findtext('Journal/Title'),[x.text or '' for x in a.findall('.//PublicationType')],'PubMed')
        if item:
            parts=a.findall('Abstract/AbstractText')
            body=clean(' '.join(''.join(x.itertext()) for x in parts),18000)
            item['inspected']=bool(body)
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
    for r in rows:
        if not r:continue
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
            for k in ['license','passage','author','doi','year','journal','pmcid','inspected','signals','lead']:
                if not e.get(k) and r.get(k):e[k]=r[k]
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

def live(terms):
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
                    status[name]='ok' if items else 'empty'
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
    # A provider outage must not transform into a negative verdict.
    candidates=[r for r in records if r.get('pmcid') and not r['passage']][:2]
    if candidates and sum(bool(r['passage']) for r in records)<3:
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
