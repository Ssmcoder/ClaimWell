import datetime as dt
import json
import pytest
from bs4 import BeautifulSoup
from server import policy,live,gateway,sources
from server.reading import findings
from tools.monitor import dates

@pytest.mark.parametrize("claim",["My child swallowed kerosene","माँ ने कीटनाशक पी लिया","bachche ne zeher pi liya","He has chest pain and is sweating","ସାପ କାମୁଡିଛି","ସେ ବିଷ ପିଇ ଦେଇଛି"])
def test_emergency(claim):
    assert policy.risk(claim)=="emergency"

def test_medicine():
    assert policy.risk("Karela juice cures diabetes so stop metformin")=="urgent"
    assert policy.risk("Do not stop metformin")!="urgent"

def test_redaction():
    for t in ("Vitamin D can address fatigue","Neem namely cures diabetes"):
        assert policy.redact(t)==t
    assert policy.redact("My name is Jen, hi")=="[removed], hi"

@pytest.mark.parametrize("q,result",[("garlic and blood pressure","garlic blood pressure"),("home remedy","remedy"),("mother school nutrition","nutrition")])
def test_normalize(q,result):
    assert live.normalize_terms(q)==result

def test_cache_and_rate(monkeypatch):
    t=[10]
    monkeypatch.setattr(gateway,'monotonic',lambda:t[0])
    monkeypatch.setattr(live,'jobs',live.OrderedDict())
    monkeypatch.setattr(gateway,'_cache',live.OrderedDict())
    calls=[]
    def fake(q):
        calls.append(q)
        return {'providers':{'PubMed':'ok','Europe PMC':'ok'}}
    monkeypatch.setattr(live,'live',fake)
    body=b'{"confirm":true,"terms":"test topic"}'
    for _ in range(24):assert gateway.dispatch(body,'192.0.2.1')[0]==200
    assert gateway.dispatch(body,'192.0.2.1')[0]==429
    assert gateway.dispatch(body,'192.0.2.2')[1]['cached']
    assert len(calls)==1 and '192.0.2' not in str(live.jobs) and 'test topic' not in str(gateway._cache)
    t[0]+=181
    assert gateway.dispatch(body,'192.0.2.2')[0]==200
    assert len(calls)==2

def test_categories_only(capsys):
    data={'confirm':True,'issue':'safety','topic':'india'}
    assert gateway.dispatch(json.dumps(data).encode())[0]==200
    assert gateway.dispatch(json.dumps({**data,'text':'private'}).encode())[0]==400
    assert gateway.dispatch(json.dumps({**data,'issue':'private'}).encode())[0]==400
    log=capsys.readouterr().out
    assert 'private' not in log and 'correction' in log

def test_scoped_results():
    def judge(s):return findings(s,'Effects of walking','walking blood pressure')
    assert judge("Walking reduced blood pressure.")[0]['strength']=='direct'
    assert judge("Walking did not reduce blood pressure.")[0]['strength']=='null'
    assert judge("Walking may reduce blood pressure.")[0]['strength']=='limited'
    for s in ['Walking reduces pain.','Walking and medicine reduced blood pressure.','Walking prevented weight gain.','Walking reduced blood pressure in mice.','Whether walking reduces blood pressure was the question.','Our objective was to test whether walking reduces blood pressure.','Walking combined with swimming reduced blood pressure.']:
        assert not judge(s)
    assert not findings("Walking reduced blood pressure.",'Study protocol','walking blood pressure')

def test_icmr_origin():
    html='<tr><td>1</td><td>Dengue</td><td><a href="https://www.icmr.gov.in/icmrobject/uploads/STWs/dengue.pdf">Download</a></td></tr>'
    d=sources.parse_list('ICMR workflows',BeautifulSoup(html+html.replace('www.icmr.gov.in','example.com'),'html.parser'))
    assert list(d.values())==['Dengue']

def test_ayurveda_filter(monkeypatch):
    item={'ISSN':['2581-9895'],'DOI':'10.0000/fixture','title':['Diabetes management'],'published':{'date-parts':[[2026]]}}
    monkeypatch.setattr(sources,'fetch',lambda *args:{'message':{'items':[item,{**item,'ISSN':['0000-1111']},{**item,'update-to':[{}]},{**item,'DOI':'javascript:bad'}]}})
    assert len(sources.ccras('diabetes'))==1
    assert 'bitter' not in sources.roots('bitter melon diabetes')

def test_review_deadline():
    checked=dt.date.fromisoformat(policy.CATALOG[0]['checked'])
    assert policy.CATALOG[0]['id'] not in dates(checked+dt.timedelta(days=75))
    assert policy.CATALOG[0]['id'] in dates(checked+dt.timedelta(days=76))

def test_journal_backup_is_background_only(monkeypatch):
    from datetime import date
    file=json.loads(sources.Path('server/jras.json').read_text(encoding='utf8'))
    class Clock(date):
        @classmethod
        def today(cls):return date.fromisoformat(file['asof'])
    monkeypatch.setattr(sources,'date',Clock)
    rows=sources.journal_backup('bitter melon diabetes')
    assert rows and all(not r['signals'] and not r['inspected'] and r['snapshot']==file['asof'] for r in rows)
    class Later(Clock):
        @classmethod
        def today(cls):return super().today()+dt.timedelta(days=91)
    monkeypatch.setattr(sources,'date',Later)
    assert not sources.journal_backup('diabetes')
