"""Single-user local research preview. The only network listener is the loopback launcher."""
import asyncio, datetime as dt, time, secrets, os, json, sqlite3, re, contextlib, mimetypes
from pathlib import Path
from collections import deque
from typing import Literal
from fastapi import FastAPI, Request, HTTPException, Depends
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ConfigDict
from . import policy as p, connectors as net, review, maintenance

BASE=Path(__file__).resolve().parents[1]
STATE=Path(os.environ.get('CW_STATE',BASE/'.local'))
STATE.mkdir(parents=True,exist_ok=True)
DB=STATE/'reviews.sqlite'
TOKEN=secrets.token_urlsafe(26)
DEADLINE=time.monotonic()+8*3600
JOBS,NOTES,LIMITS={},{},{}
def now():return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
@contextlib.contextmanager
def db():
    c=sqlite3.connect(DB,timeout=4)
    c.row_factory=sqlite3.Row
    try:
        with c:yield c
    finally:c.close()
with db() as con:con.executescript((BASE/'server'/'001.sql').read_text(encoding='utf8'))
def _expire_sessions():
    t=time.monotonic()
    for cache in [JOBS,NOTES,LIMITS]:
        for key,item in list(cache.items()):
            if item['expires']<=t:cache.pop(key,None)
def _expire_reports():
    with db() as c:c.execute("DELETE FROM reports WHERE created < ?",((dt.datetime.now(dt.timezone.utc)-dt.timedelta(days=30)).isoformat(),))
def cleanup():
    _expire_sessions()
    _expire_reports()

@contextlib.asynccontextmanager
async def startup(app):
    async def sweep():
        while True:
            _expire_sessions()
            await asyncio.to_thread(_expire_reports)
            await asyncio.sleep(60)
    tasks=[asyncio.create_task(sweep())]
    if os.getenv("CW_MONITOR")=="1":tasks.append(asyncio.create_task(maintenance.schedule()))
    yield
    for task in tasks:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):await task
    JOBS.clear();NOTES.clear()
app=FastAPI(title='ClaimWell local API',docs_url=None,redoc_url=None,lifespan=startup,version='0.1.0')
def limit(key,max_n):
    t=time.monotonic()
    item=LIMITS.setdefault(key,{'q':deque(),'expires':t+90})
    item['expires']=t+90
    q=item['q']
    while q and q[0]<t-60:q.popleft()
    if len(q)>=max_n:return True
    q.append(t)
    return False
def err(msg,code=400):return JSONResponse({'detail':msg},status_code=code,headers={'Cache-Control':'no-store'})
@app.middleware("http")
async def shield(req:Request,call_next):
    host=req.headers.get('host','')
    if not re.fullmatch(r'(?:localhost|127\.0\.0\.1)(?::\d{1,5})?',host):return err('Use the local application address.',403)
    api=req.url.path.startswith('/v1/') or req.url.path.startswith('/api/')
    if api:
        if req.url.path in ('/api/analyze','/api/research','/api/media') and req.method!='POST':
            return err('POST required.',405)
        if req.headers.get('sec-fetch-site')=='cross-site' or req.headers.get('origin',str(req.base_url).rstrip('/'))!=str(req.base_url).rstrip('/'):return err('Cross-origin request refused.',403)
        if req.method not in ('GET','HEAD'):
            if req.headers.get('x-claimwell')!='1' or req.headers.get('content-type','').split(';')[0]!='application/json':return err('JSON required.',415)
            length=req.headers.get('content-length','')
            if not length.isdecimal() or len(length)>8 or int(length) > ({'/api/analyze':8192,'/api/media':4_000_000}.get(req.url.path,110000)) or 'transfer-encoding' in req.headers:return err('Request too large.',413)
        if limit('all',500):return err('Too many requests. Retry in a minute.',429)
        sid=req.cookies.get('cw','')
        req.state.sid=sid if re.fullmatch(r'[a-zA-Z0-9_-]{43}',sid) else secrets.token_urlsafe(32)
    response=await call_next(req)
    if api and req.cookies.get('cw')!=req.state.sid:response.set_cookie('cw',req.state.sid,httponly=True,samesite='strict',path='/v1')
    response.headers.update({'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store' if api else 'no-cache','Permissions-Policy':'camera=(), microphone=(self), display-capture=(), geolocation=(), payment=()','Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self'; connect-src 'self' blob:; img-src 'self' blob: data:; media-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"})
    return response
@app.post('/api/media')
async def public_media(req: Request):
    from .media import dispatch
    code,data=await asyncio.to_thread(dispatch,await req.body())
    return JSONResponse(data,status_code=code)

@app.post('/api/analyze')
async def public_analysis(req: Request):
    from .analyze import dispatch
    code,data=await asyncio.to_thread(dispatch,await req.body())
    return JSONResponse(data,status_code=code)

@app.post('/api/research')
async def public_search(req: Request):
    from .gateway import dispatch
    code,data=await asyncio.to_thread(dispatch,await req.body())
    return JSONResponse(data,status_code=code)
from fastapi.exceptions import RequestValidationError
@app.exception_handler(RequestValidationError)
async def bad(req,exc):return err('Invalid input. Check the length, choices and required fields.',422)
class Strict(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
class Intake(Strict):
    text:str=Field(min_length=1,max_length=16000)
    source:Literal['text','ocr','article']='text'
class Batch(Intake):
    claims:list[str]=Field(min_length=1,max_length=5)
    confirmed:bool=False
    region:Literal['unknown','IN','other']='unknown'
class URL(Strict):
    url:str=Field(min_length=10,max_length=4096)
class Query(Strict):
    topic:str
    keywords:str=Field(default='',max_length=90)
    allow_search:bool=False
class Report(Strict):
    subject:str
    issue:Literal['Misleading wording','Outdated source','Missing evidence','Translation issue','Safety issue','Other']
class Action(Strict):
    subject:str
    action:Literal['hold','withdraw','reset','request_review','resolve','verify']
    reason:Literal['New evidence','Safety concern','Needs verification','Sources checked','Report handled','Source changed']
    receipt:str=''
class ReviewJob(Strict):
    share_with_reviewer:bool
class Followup(Strict):
    index:int=Field(ge=0,le=4)
    field:Literal['population','outcome','lesson','explanation']
def staff(req:Request):
    auth=req.headers.get('Authorization','')
    if not auth.isascii() or not secrets.compare_digest(auth,'Bearer '+TOKEN) or time.monotonic()>DEADLINE:
        if limit('auth',8):raise HTTPException(429,'Try again in a minute.')
        raise HTTPException(403,'Use the private reviewer code from the local launcher.')
def _status_from_rows(entry,rows):
    state=next((r['action'] for r in rows if r['action'] in ['hold','withdraw','reset','request_review','verify']),'draft')
    if not p.fresh(entry):state='expired'
    return state,rows
def status(entry,con=None):
    params=(entry['id'],p.digest(entry))
    if con is not None:
        rows=[dict(x) for x in con.execute('SELECT action,reason,created FROM audit WHERE subject=? AND version=? ORDER BY id DESC',params)]
    else:
        with db() as c:
            rows=[dict(x) for x in c.execute('SELECT action,reason,created FROM audit WHERE subject=? AND version=? ORDER BY id DESC',params)]
    return _status_from_rows(entry,rows)
def _all_audits(con=None):
    def load(c):
        grouped={}
        for x in c.execute('SELECT subject,version,action,reason,created FROM audit ORDER BY id DESC'):
            grouped.setdefault((x['subject'],x['version']),[]).append({'action':x['action'],'reason':x['reason'],'created':x['created']})
        return grouped
    if con is not None:return load(con)
    with db() as c:return load(c)
def visible(entry,rows=None):
    state,rows=_status_from_rows(entry,rows) if rows is not None else status(entry)
    d={k:entry[k] for k in ['id','title','category','art','checked','query','version','hi','or']}
    if state not in ('withdraw','hold','expired'):
        d.update({k:entry[k] for k in ['summary','explanation','population','outcome','lesson','sources']})
    d.update(state=state,revisions=rows[:12],reviewed=False,shareable=False)
    return d
@app.get('/v1/library')
def library():
    audits=_all_audits()
    return {'entries':[visible(c,audits.get((c['id'],p.digest(c)),[])) for c in p.CATALOG],'topics':net.TOPICS,'hosts':[],'mode':'local_preview','instant':now()}
@app.get('/v1/library/{slug}')
def entry(slug:str):
    if slug not in p.CAT:raise HTTPException(404)
    return visible(p.CAT[slug])
@app.get('/v1/library/{slug}/revisions')
def revisions(slug:str):return entry(slug)['revisions']
@app.post('/v1/intake')
async def intake(i:Intake):
    safe=p.redact(i.text)
    claims=p.split_claims(safe)
    return {'text':safe,'level':p.risk(i.text),'claims':claims,'count':len(claims),'redacted':safe!=i.text}
@app.post('/v1/checks')
async def check(b:Batch,req:Request):
    if not b.confirmed or any(not c.strip() or len(c)>4000 for c in b.claims):raise HTTPException(422,'Confirm 1 to 5 statements under 4,000 characters each.')
    if len(JOBS)>256:raise HTTPException(429,'Private session limit reached. Clear a previous check.')
    level=p.risk(b.text+'\n'+'\n'.join(b.claims))
    results=[p.assess(c) for c in b.claims]
    if level in ('personal','emergency'):
        results=[dict(text='Personal request',level=level,match=None,related=[],verdict='cant_assess',certainty=None,reason='out_of_scope',shareable=False)]
    uid=secrets.token_urlsafe(20)
    doc={'id':uid,'level':level,'claims':results,'checked':now(),'region':b.region,'mode':'local_preview','reviewed':False}
    JOBS[uid]={'owner':req.state.sid,'expires':time.monotonic()+1800,'result':doc}
    return doc
def owned(uid,req):
    item=JOBS.get(uid)
    if not item or item['expires']<=time.monotonic() or item['owner']!=req.state.sid:raise HTTPException(404,'Private result unavailable.')
    return item['result']
@app.get('/v1/checks/{uid}')
async def retrieve(uid:str,req:Request):return owned(uid,req)
@app.delete('/v1/checks/{uid}')
async def delete(uid:str,req:Request):
    owned(uid,req);JOBS.pop(uid,None);NOTES.pop(uid,None)
    return {'deleted':True}
@app.delete('/v1/session')
async def clear(req:Request):
    for k,v in list(JOBS.items()):
        if v['owner']==req.state.sid:JOBS.pop(k,None);NOTES.pop(k,None)
    return {'deleted':True}
@app.post('/v1/checks/{uid}/followups')
async def followup(uid:str,b:Followup,req:Request):
    doc=owned(uid,req)
    if b.index>=len(doc['claims']):raise HTTPException(404)
    k=doc['claims'][b.index]['match']
    if not k:return {'answer':'There is no verified match. Recheck the wording or search the research sources.'}
    item=await asyncio.to_thread(visible,p.CAT[k])
    return {'answer':item.get(b.field,'This summary is on hold.'),'sources':item.get('sources',[])}
@app.post('/v1/checks/{uid}/review')
async def send(uid:str,b:ReviewJob,req:Request):
    d=owned(uid,req)
    if not b.share_with_reviewer:
        NOTES.pop(uid,None)
        return {'sent':False}
    if d['level'] in ('personal','emergency'):raise HTTPException(422,'Personal details are excluded.')
    NOTES[uid]={'claims':[c['text'] for c in d['claims']],'level':d['level'],'expires':JOBS[uid]['expires']}
    return {'sent':True}
@app.post('/v1/articles')
async def read(b:URL):
    if limit('reader',8):raise HTTPException(429,'Reader is busy. Try pasting text.')
    try:return {'text':await asyncio.wait_for(asyncio.to_thread(net.article,b.url),10)}
    except Exception:raise HTTPException(422,'Could not read this page safely. Paste a short public passage instead.')
@app.post('/v1/research')
async def search(b:Query):
    if b.topic=='custom':
        from .live import normalize_terms
        try:
            if (not b.allow_search or p.redact(b.keywords)!=b.keywords
                    or p.risk(b.keywords) in ('personal','urgent','emergency')
                    or re.search(r'\b(call|from|live|doctor|at|home)\b',b.keywords,re.I)):
                raise ValueError()
            b.keywords=normalize_terms(b.keywords)
        except ValueError:
            raise HTTPException(422,'Use general English research terms only. Remove names, dates and personal details and confirm the sharing notice.')
    elif b.topic not in net.TOPICS or b.keywords:raise HTTPException(422,'Select an available public topic.')
    if limit('research',12):raise HTTPException(429,'Research limit reached. Try later.')
    return {'blocks':await net.research(b.topic,b.keywords),'term':b.keywords or net.TOPICS[b.topic],'checked':now()}
@app.post('/v1/reports')
async def submit(b:Report):
    if b.subject not in [*p.CAT,'general']:raise HTTPException(400)
    if limit('reports',12):raise HTTPException(429,'Please retry later.')
    return await asyncio.to_thread(_store_report,b)
def _store_report(b):
    code=secrets.token_hex(10)
    with db() as c:
        c.execute('INSERT INTO reports VALUES(?,?,?,?,?)',(code,b.subject,b.issue,'open',now()))
        if b.subject in p.CAT and b.issue=='Safety issue':
            c.execute('INSERT INTO audit(subject,version,action,reason,created) VALUES(?,?,?,?,?)',(b.subject,p.digest(p.CAT[b.subject]),'hold','Safety concern',now()))
    return {'receipt':code}
class Receipt(Strict):
    receipt:str=Field(min_length=20,max_length=20)
@app.post('/v1/receipt')
def receipt(b:Receipt):
    with db() as c:r=c.execute('SELECT status FROM reports WHERE receipt=?',(b.receipt,)).fetchone()
    if not r:raise HTTPException(404,'No current receipt.')
    return dict(r)
@app.get('/v1/staff',dependencies=[Depends(staff)])
async def queue():
    _expire_sessions()
    data=await asyncio.to_thread(_queue)
    data['packets']=[{'claims':x['claims'],'level':x['level']} for x in NOTES.values() if x['expires']>time.monotonic()]
    return data

def _queue():
    with db() as c:
        c.execute("DELETE FROM reports WHERE created < ?",((dt.datetime.now(dt.timezone.utc)-dt.timedelta(days=30)).isoformat(),))
        reports=[dict(x) for x in c.execute('SELECT * FROM reports ORDER BY created DESC LIMIT 100')]
        validators=[dict(x) for x in c.execute('SELECT source,status,checked FROM monitor')]
        audits=_all_audits(c)
    return {'models':review.enabled(),'validators':validators,'reports':reports,'records':[dict(**c,state=_status_from_rows(c,audits.get((c['id'],p.digest(c)),[]))[0]) for c in p.CATALOG]}
@app.post('/v1/staff/challenge/{slug}',dependencies=[Depends(staff)])
async def challenge(slug:str):
    if slug not in p.CAT:raise HTTPException(404)
    if not review.enabled():raise HTTPException(503,'The two local language models have not been configured.')
    if limit('challenge',3):raise HTTPException(429,'Please wait before starting another model check.')
    try:return await review.second_read(p.CAT[slug])
    except Exception:raise HTTPException(503,'Independent check failed. Manual review required.')
@app.post('/v1/staff/action',dependencies=[Depends(staff)])
def action(b:Action):
    with db() as c:
        c.execute('BEGIN IMMEDIATE')
        if b.action=='resolve':
            if not c.execute("UPDATE reports SET status='resolved' WHERE receipt=? AND subject=?",(b.receipt,b.subject)).rowcount:raise HTTPException(404)
        elif b.subject not in p.CAT:raise HTTPException(400)
        elif status(p.CAT[b.subject],c)[0] in ('hold','withdraw') and b.action not in ('hold','withdraw','reset'):raise HTTPException(409,'Restore the draft first.')
        version=p.digest(p.CAT[b.subject]) if b.subject in p.CAT else '-'
        c.execute('INSERT INTO audit(subject,version,action,reason,created) VALUES(?,?,?,?,?)',(b.subject,version,b.action,b.reason,now()))
    return {'saved':True}
mimetypes.add_type('application/wasm','.wasm')
mimetypes.add_type('application/javascript','.mjs')
app.mount('/',StaticFiles(directory=str(BASE/'dist'),html=True,check_dir=False),name='ui')
