"""Deterministic checks for provider failure, concurrent searches and evidence scope."""
import asyncio
import json
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from email.message import Message
from pathlib import Path
from threading import Event
from types import SimpleNamespace
from unittest.mock import MagicMock
import xml.etree.ElementTree as ET

import pytest
from server import connectors, gateway, live, sources
from server.reading import findings


@pytest.mark.parametrize('term,expected', json.loads(Path('tests/term_cases.json').read_text()))
def test_shared_terms(term, expected):
    if expected:
        assert live.normalize_terms(term)==expected
    else:
        with pytest.raises(ValueError):
            live.normalize_terms(term)


def test_medline_date_correction_and_retraction(monkeypatch):
    def record(n, notice=''):
        return f"""<PubmedArticle><MedlineCitation><PMID>{n}</PMID>
        <Article><Journal><JournalIssue><PubDate><MedlineDate>2024 Jan-Feb</MedlineDate>
        </PubDate></JournalIssue></Journal><ArticleTitle>Study {n}</ArticleTitle>
        <Abstract><AbstractText>Tea reduced nausea.</AbstractText></Abstract></Article>
        <CommentsCorrections RefType="{notice}"/></MedlineCitation></PubmedArticle>"""
    notices=['','ErratumIn','RetractionIn','RetractionOf','ExpressionOfConcernIn']
    root=ET.fromstring('<PubmedArticleSet>'+''.join(record(i,s) for i,s in enumerate(notices,1))+'</PubmedArticleSet>')
    monkeypatch.setattr(live,'fetch',lambda *args:root if len(args)==3 else {'esearchresult':{'idlist':list('12345')}})
    rows=live.pm('tea nausea')
    assert rows[0]['year']=='2024'
    assert rows[1]['corrected']
    assert rows[2:]==[{'excluded':i} for i in '345']
    other=dict(rows[1],corrected=False,providers=['Europe PMC'],passage='older abstract')
    merged=live.merge([other,rows[1]])[0]
    assert merged['corrected'] and not merged['signals'] and not merged['passage']


def test_pacing_does_not_block_admission_or_mutate_parameters(monkeypatch):
    waiting, resume = Event(),Event()
    monkeypatch.setattr(live,'last',100)
    monkeypatch.setattr(live,'time',SimpleNamespace(monotonic=lambda:100,sleep=lambda _: (waiting.set(),resume.wait(3))))
    monkeypatch.setattr(live,'jobs',OrderedDict())
    monkeypatch.setenv('NCBI_API_KEY','fixture')
    base=live.EUTILS+'esearch.fcgi'
    opener=MagicMock()
    response=opener.open.return_value.__enter__.return_value
    response.geturl.return_value=base
    response.read.return_value=b'{}'
    monkeypatch.setattr(live.request,'build_opener',lambda handler:opener)
    params={'db':'pubmed'}
    with ThreadPoolExecutor(2) as pool:
        request=pool.submit(live.fetch,base,params)
        try:
            assert waiting.wait(2)
            assert pool.submit(live.allow).result(timeout=1)
        finally:
            resume.set()
        assert request.result()=={}
    assert params=={'db':'pubmed'}


@pytest.mark.parametrize('url',['http://example.org/','https://other.example.org/','https://example.org:8443/','https://user@example.org/'])
def test_redirect_refused_before_following(url):
    h=live._SameHostRedirect('example.org')
    with pytest.raises(ValueError):
        h.redirect_request(live.request.Request('https://example.org/'),None,302,'',{},url)


def test_scoped_predicates():
    def read(s,q='tea nausea'):
        return [(r['effect'],r['strength']) for r in findings(s,'Study',q)]
    assert read('Tea reduced nausea. Tea reduced nausea.')==[('down','direct')]
    assert read('Steam did not reduce nausea.')==[]
    assert read('Teaching reduced nausea.')==[]
    assert read('Tea did not reduce nauseating effects.')==[]
    text='Tea did not prevent infection, but reduced nausea.'
    assert read(text)==[('down','limited')]
    assert read(text,'tea infection')==[('prevent','null')]
    assert read('Tea reduced nausea but did not reduce pain.')==[('down','limited')]
    assert read('Tea did not reduce nausea but coffee reduced nausea.')==[('down','null')]
    assert read('Tea did not reduce pain but coffee reduced nausea.')==[]
    assert read('There is no evidence that tea reduces nausea.')==[('down','null')]


def test_article_validates_every_address_and_tries_ipv4_first(monkeypatch):
    pool=['2606:4700:4700::1111','93.184.216.34']
    attempted=[]
    monkeypatch.setattr(connectors.socket,'getaddrinfo',lambda *a,**k:[(0,0,0,0,(ip,443)) for ip in pool])
    sock=MagicMock()
    def connect(address,**kwargs):
        attempted.append(address[0])
        if len(attempted)==1:raise OSError('fixture')
        return sock
    monkeypatch.setattr(connectors.socket,'create_connection',connect)
    monkeypatch.setattr(connectors.ssl,'create_default_context',MagicMock())
    cons=[MagicMock(),MagicMock()]
    monkeypatch.setattr(connectors.http.client,'HTTPSConnection',MagicMock(side_effect=cons))
    res=cons[1].getresponse.return_value
    res.status=200
    res.headers=Message()
    res.headers['Content-Type']='text/html'
    res.getheader.return_value='identity'
    res.read1.side_effect=[b'<main><p>This is an ordinary fixture with a long enough sentence for the reader.</p></main>',b'']
    assert 'fixture' in connectors.article('https://www.who.int/topics')
    assert attempted==pool[::-1]
    sock.close.assert_called_once()
    for conn in cons:conn.close.assert_called_once()
    for local in ['127.0.0.1','224.0.0.1','::1']:
        pool[-1]=local
        with pytest.raises(ValueError):connectors.article('https://www.who.int/topics')
    assert len(attempted)==2


def test_404_and_connector_lru(monkeypatch):
    class Client:
        def __init__(self,**kw):pass
        async def __aenter__(self):return self
        async def __aexit__(self,*args):pass
        async def get(self,*args,**kwargs):
            assert not connectors.LOCK.locked()
            return SimpleNamespace(status_code=404)
    monkeypatch.setattr(connectors.httpx,'AsyncClient',Client)
    monkeypatch.setattr(connectors,'_ncbi_next',0)
    monkeypatch.delenv('FACT_CHECK_KEY',raising=False)
    old=connectors.time.monotonic()
    cache=OrderedDict([('expired',(old-901,[]))]+[(str(i),(old,[])) for i in range(64)])
    monkeypatch.setattr(connectors,'CACHE',cache)
    asyncio.run(connectors.research('0'))
    blocks=asyncio.run(connectors.research('iron'))
    assert [b['status'] for b in blocks]==['no match']*3
    assert len(cache)==64 and '0' in cache and '1' not in cache and 'expired' not in cache


@pytest.mark.parametrize('outcome',['ok','unavailable','error'])
def test_concurrent_searches_share_one_result(monkeypatch,outcome):
    entered,release,waiting=Event(),Event(),Event()
    calls=[]
    class TrackedFuture(gateway.Future):
        def result(self,*a,**kw):
            waiting.set()
            return super().result(*a,**kw)
    def fetch(q):
        calls.append(q)
        entered.set()
        release.wait(3)
        if outcome=='error':raise ValueError('fixture')
        return {'providers':{'PubMed':outcome,'Europe PMC':'ok'}}
    monkeypatch.setattr(gateway,'Future',TrackedFuture)
    monkeypatch.setattr(gateway,'_cache',OrderedDict())
    monkeypatch.setattr(live,'live',fetch)
    with ThreadPoolExecutor(2) as pool:
        first=pool.submit(gateway.cached,'tea nausea')
        assert entered.wait(2)
        second=pool.submit(gateway.cached,'Tea Nausea')
        try:assert waiting.wait(2)
        finally:release.set()
        for task in (first,second):
            if outcome=='error':
                with pytest.raises(ValueError):task.result()
            else:assert task.result()['providers']['PubMed']==outcome
    assert len(calls)==1 and not gateway._inflight
    assert bool(gateway._cache)==(outcome=='ok')


def test_expired_directory_returns_while_one_refresh_runs(monkeypatch):
    name='WHO'
    saved={'https://www.who.int/health-topics/dengue':'Dengue'}
    monkeypatch.setattr(sources,'directory_cache',{name:(sources.time.monotonic()-22000,saved)})
    started,finish=Event(),Event()
    def slow(n):
        started.set()
        finish.wait(2)
        raise OSError('fixture')
    monkeypatch.setattr(sources,'_load',slow)
    monkeypatch.setattr(sources,'_retry_after',{})
    assert isinstance(sources.directory(name),sources.SavedDirectory)
    assert started.wait(1)
    assert sources.directory(name)==saved
    finish.set()
    for _ in range(100):
        if name not in sources._refreshing:break
        sources.time.sleep(.01)
    assert name not in sources._refreshing
    assert sources.directory(name)==saved
