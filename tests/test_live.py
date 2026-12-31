import json
import pytest
from server import live, gateway, sources

@pytest.fixture(autouse=True)
def offline(monkeypatch):
    monkeypatch.setattr(sources,'references',lambda *args:[])
    monkeypatch.setattr(sources,'ccras',lambda q:[])
    gateway._cache.clear()
    live.jobs.clear()


@pytest.mark.parametrize('bad',['','  ',None,123, 'name bob','someone@example.com','my illness', 'private 1234567','https://bad.example', 'flu OR cancer', 'X '*13, 'phone 123'])
def test_terms_reject(bad):
    with pytest.raises(ValueError):live.normalize_terms(bad)

def record(pmid='123',doi='10.1111/test',title='Ginger nausea',source='PubMed'):
    return live.make(pmid,title,'2021',doi,'Journal',['Systematic Review'],source)

def test_duplicate():
    m=live.merge([record(),record(source='Europe PMC'),record(pmid='456')])
    assert len(m)==1 and len(m[0]['providers'])==2 and m[0]['url']=='https://pubmed.ncbi.nlm.nih.gov/123/'
    assert len(live.merge([record(),record(doi='10.1212/test',source='Europe PMC')])[0]['providers'])==1
    assert record(title='Retracted: trial') is None
    assert record(pmid='no') is None
    assert record(doi='https://bad.example')['doi']==''
    assert record(title='Protocol of a systematic review')['type']=='other'

def test_partial_and_cross_provider_flag(monkeypatch):
    monkeypatch.setattr(live,'medline',lambda q:[])
    monkeypatch.setattr(live,'pm',lambda q:[record()])
    monkeypatch.setattr(live,'europe',lambda q:[{'excluded':'123'}])
    assert not live.live('ginger nausea')['records']
    def fail(q):raise TimeoutError()
    monkeypatch.setattr(live,'europe',fail)
    d=live.live('ginger nausea')
    assert {k:d['providers'][k] for k in ('Europe PMC','PubMed','MedlinePlus')}=={'Europe PMC':'unavailable','PubMed':'ok','MedlinePlus':'empty'}
    assert len(d['records'])==1

def test_no_implicit_consent(monkeypatch):
    monkeypatch.setattr(live,'live',lambda q:{'confirmed':q})
    for obj in ({'terms':'ginger nausea'},{'terms':'ginger','confirm':'true'},{'terms':'ginger','claim':'hidden','confirm':True},{'url':'http://example.com/x','confirm':True}):
        assert gateway.dispatch(json.dumps(obj).encode())[0]==400
    assert gateway.dispatch(b'x'*1025)[0]==413
    assert gateway.dispatch(b'{"terms":"ginger nausea","confirm":true}')[0]==200

def test_license(monkeypatch):
    text='The fictional topic showed no significant effect in this study.'
    item={'source':'MED','id':'345','isOpenAccess':'Y','title':'Study','abstractText':text,'license':'cc by-nc'}
    monkeypatch.setattr(live,'fetch',lambda *args:{'resultList':{'result':[item]}})
    assert not live.europe('topic')[0]['passage']
    item['license']='cc by'
    assert live.europe('topic')[0]['passage']==text
    assert live.extract(text+' Further research should examine how this topic can reduce costs.', 'topic')==text
    assert not live.extract(text,'colds')

def test_pmc_fallback_license_and_identity(monkeypatch):
    row=dict(record(),pmcid='PMC777',author='Example Author')
    sentence='Ginger showed no effect on nausea in a fictional group.'
    meta={'article-id_pmid':'123','article-id_pmc':'PMC777','article-id_doi':row['doi']}
    doc={'id':'PMC777','infons':{'license':'CC BY-NC'},'passages':[{'infons':meta},{'text':sentence,'infons':{'section_type':'ABSTRACT','type':'abstract'}}]}
    monkeypatch.setattr(live,'fetch',lambda *args:[{'documents':[doc]}])
    assert not live.pubmed_open(row,'ginger nausea')
    doc['infons']['license']='CC BY'
    meta['article-id_pmid']='999'
    assert not live.pubmed_open(row,'ginger nausea')
    meta['article-id_pmid']='123'
    assert live.pubmed_open(row,'ginger nausea')
    assert row['passage']==sentence and row['sourcePmc']

def test_weight_checksums_and_translations():
    from pathlib import Path
    root=Path(__file__).resolve().parents[1]
    def load(rel):return json.loads((root/rel).read_text(encoding='utf8'))
    expected=[{'path':f['path'],'sha256':f['sha256']} for f in load('public/models/manifest.json') if f['path'].endswith(('.onnx','shruti.json'))]
    assert expected==load('src/weights.json')
    assert len(expected)==10
    for language in ['hi','or']:
        files={f['path'].split('/')[-1] for f in expected if '/'+language+'/onnx-int8/' in f['path']}
        assert files=={'frontend.onnx','encoder.onnx','decoder.onnx','shruti.json'}
    notes=load('src/notes.json')
    for entry in load('server/catalog.json'):
        assert len(notes[entry['id']])==5+len(entry['sources'])
    for pair in [*load('src/ui.json').values(),*(v for group in notes.values() for v in group)]:
        assert len(pair)==2 and all(s.strip() for s in pair)
def test_medline_tags_and_hosts(monkeypatch):
    import xml.etree.ElementTree as ET
    tree=ET.fromstring("""<nlmSearchResult><list>
    <document url="https://medlineplus.gov/sodium.html"><content name="title">&lt;span&gt;Sodium&lt;/span&gt;</content>
    <content name="FullSummary">A simulated summary describes the role of sodium in a fictional population.</content></document>
    <document url="https://example.com/"><content name="title">Sodium</content></document></list></nlmSearchResult>""")
    monkeypatch.setattr(live,'fetch',lambda *args:tree)
    rows=live.medline('sodium')
    assert len(rows)==1 and rows[0]['title']=='Sodium' and rows[0]['passage'].startswith('A simulated')
    monkeypatch.setattr(live,'pm',lambda q:[])
    monkeypatch.setattr(live,'europe',lambda q:[])
    result=live.live('sodium')
    assert not result['records'] and result['guidance']==rows

def test_medline_requires_the_relationship(monkeypatch):
    import xml.etree.ElementTree as ET
    xml=ET.fromstring("""<nlmSearchResult><list><document url="https://medlineplus.gov/sodium.html">
    <content name="title">Sodium</content><content name="FullSummary">High blood pressure alone is mentioned in the context of this demonstration.</content>
    </document></list></nlmSearchResult>""")
    monkeypatch.setattr(live,'fetch',lambda *args:xml)
    assert live.medline('sodium hypertension blood pressure')[0]['passage']==''
    xml.find(".//content[@name='FullSummary']").text="A synthetic example examining dietary sodium and blood pressure in adults."
    assert live.medline('sodium hypertension blood pressure')[0]['passage'].startswith('A synthetic example')
