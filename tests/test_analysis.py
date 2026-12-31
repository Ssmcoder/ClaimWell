"""Offline provider contract, privacy and routing regression checks."""
import json
from copy import deepcopy
from unittest.mock import Mock

import httpx
import pytest

from server import analyze as a, gateway, live, media, policy

_real_live = live.live
TRIAGE = dict(medical=True, english='Study claim', query='ginger AND nausea + (vomiting) OR nausea')
VERDICT = dict(verdict='mixed', confidence='moderate', basis='retrieved_evidence',
               short_answer='The effect depends on the outcome.',
               explanation='The first endpoint changed. The other did not.',
               what_to_do='Discuss treatment with a clinician.', warning='', source_ids=[1])
ROW = dict(title='Synthetic record', _abstract='Restricted fixture abstract.',
           url='https://pubmed.ncbi.nlm.nih.gov/123/', pmid='123', type='review')


def body(claim, **fields):
    return json.dumps({'claim': claim, 'confirm': True, **fields}, ensure_ascii=False).encode()


@pytest.fixture(autouse=True)
def isolate(monkeypatch):
    monkeypatch.setenv('GEMINI_API_KEY', 'mock-credential')
    monkeypatch.delenv('GEMINI_MODEL', raising=False)
    monkeypatch.delenv('GEMINI_FALLBACK_MODEL', raising=False)
    monkeypatch.setattr(a, '_cache', a.OrderedDict())
    monkeypatch.setattr(live, 'jobs', live.OrderedDict())
    monkeypatch.setattr(live, 'live', Mock(return_value={'records': [ROW, dict(ROW, corrected=True)]}))
    monkeypatch.setattr(httpx, 'post', Mock(side_effect=AssertionError('No network in unit tests')))


def replies(*items):
    calls = []
    def send(url, **kwargs):
        index = len(calls)
        calls.append((url, deepcopy(kwargs)))
        item = items[index]
        if isinstance(item, int):
            return httpx.Response(item)
        text = item if isinstance(item, str) else json.dumps(item)
        return httpx.Response(200, json={'candidates': [{'content': {'parts': [{'text': text}]}}]})
    httpx.post.side_effect = send
    return calls


def test_exact_input_evidence_mapping_and_redaction(capsys):
    calls = replies(TRIAGE, dict(VERDICT, source_ids=[0, 1, 500, -3, 2, 1]))
    claim = 'My name is Reena, ID AB123, +91 9876543210. Tea does not cure colds in 2 days.'
    status, answer = a.dispatch(body(claim))
    assert status == 200
    assert answer['source_ids'] == [1]
    assert answer['sources'] == [dict(id=1, title=ROW['title'], url=ROW['url'])]
    assert answer['basis'] == 'retrieved_evidence'
    assert '_abstract' not in str(answer) and ROW['_abstract'] not in str(answer)
    live.live.assert_called_once_with('ginger nausea vomiting', internal=True)
    for url, options in calls:
        assert url.endswith('gemini-3.8-flash:generateContent')
        assert options['headers']['x-goog-api-key'] == 'mock-credential'
        payload = options['json']
        assert 'tools' not in payload and 'responseJsonSchema' in payload['generationConfig']
        assert all(s not in str(payload) for s in ['mock-credential', 'Reena', '9876543210', 'AB123'])
        assert 'not cure colds in 2 days' in str(payload)
    assert ROW['_abstract'] in str(calls[1]) and ROW['url'] not in str(calls[1])
    assert not capsys.readouterr().out
    assert claim not in str(a._cache)


@pytest.mark.parametrize('broken', ['not JSON', '{}', dict(VERDICT, confidence='sure'),
                                    dict(VERDICT, source_ids=[True]), dict(VERDICT, explanation='Only one.'),
                                    dict(VERDICT, warning='https://invented.invalid/')])
def test_invalid_verdict_retry_once(broken):
    calls = replies(TRIAGE, broken, VERDICT)
    assert a.dispatch(body('Tea is helpful'))[0] == 200
    assert len(calls) == 3


def test_invalid_twice_no_cache_and_missing_key(monkeypatch):
    calls = replies('invalid', 'invalid')
    assert a.dispatch(body('Unknown claim')) == (503, {'error': 'unavailable'})
    assert len(calls) == 2 and not a._cache
    monkeypatch.delenv('GEMINI_API_KEY')
    assert a.dispatch(body('Unknown claim'))[0] == 503
    assert len(calls) == 2


@pytest.mark.parametrize('status', [429, 500, 502, 503, 599])
def test_fallback(status):
    calls = replies(status, TRIAGE, status, VERDICT)
    assert a.dispatch(body('Health example'))[0] == 200
    assert ['gemini-3.5-flash-lite' in url for url, _ in calls] == [False, True, False, True]


def test_no_fallback_for_bad_key():
    calls = replies(403)
    assert a.dispatch(body('Health example'))[0] == 503
    assert len(calls) == 1


def test_general_knowledge_on_timeout_unrelated_or_invented_ids():
    for i, ids in enumerate(([1], [], [9])):
        live.live.side_effect = TimeoutError() if i == 0 else None
        replies(TRIAGE, dict(VERDICT, source_ids=ids))
        status, answer = a.dispatch(body('Example ' + str(i)))
        assert status == 200 and answer['basis'] == 'general_knowledge'
        assert answer['sources'] == answer['source_ids'] == []


def test_article_cannot_supply_its_own_evidence_or_reuse_cached_citations():
    calls = replies(TRIAGE, VERDICT, TRIAGE, VERDICT)
    assert a.dispatch(body('A sample'))[1]['sources']
    key = a.source_key(ROW['url'].rstrip('/') + '?ref=test')
    assert not a.dispatch(body('A sample', exclude=key))[1]['sources']
    assert ROW['_abstract'] not in str(calls[-1])


def test_unrelated_and_cache():
    calls = replies(dict(medical=False, query='', english=''))
    for _ in range(2):
        status, data = a.dispatch(body('A sporting event'))
        assert status == 200 and data['verdict'] == 'not_medical' and data['basis'] == 'none'
        assert not data['sources']
    assert len(calls) == 1
    live.live.assert_not_called()


@pytest.mark.parametrize('text', ['My child swallowed poison', 'I want to die', 'Self-harm',
    'I have chest pain', 'मुझे आत्महत्या के विचार आते हैं', 'ମୁଁ ଆତ୍ମହତ୍ୟା କରିବାକୁ ଚାହେଁ'])
def test_emergency_without_any_external_call(text):
    assert a.dispatch(body(text)) == (200, {'emergency': True})
    assert media.dispatch(json.dumps({'text': text, 'confirm': True}).encode()) == (200, {'emergency': True})
    httpx.post.assert_not_called()
    live.live.assert_not_called()


def test_safety_and_limits():
    calls = replies(TRIAGE, VERDICT, TRIAGE, VERDICT)
    assert 'clinician' in a.dispatch(body('Can I take this medication?'))[1]['what_to_do']
    assert a.dispatch(body('Stop insulin'))[1]['warning']
    assert a.dispatch(body('a'*1001))[0] == 400
    assert a.dispatch(b'x'*8193)[0] == 413
    assert a.dispatch(body('test', confirm=False))[0] == 400
    assert len(calls) == 4
    for _ in range(22):
        assert a.dispatch(body('Stop insulin'))[0] == 200
    assert a.dispatch(body('Stop insulin'))[0] == 429


def test_public_research_never_returns_abstract(monkeypatch):
    from server import sources
    monkeypatch.setattr(live, 'live', _real_live)
    monkeypatch.setattr(live, 'pm', lambda q: [dict(live.make('123', 'Tea', '2025', '', '', [], 'PubMed'), _abstract='secret')])
    for mod, name in ((live, 'europe'), (live, 'medline'), (sources, 'ccras'), (sources, 'references')):
        monkeypatch.setattr(mod, name, lambda *args: [])
    assert 'secret' in str(live.live('ginger', internal=True))
    monkeypatch.setattr(gateway, '_cache', gateway.OrderedDict())
    assert 'secret' not in str(gateway.dispatch(b'{"terms":"ginger","confirm":true}', '203.0.113.64'))


def test_media_consent_selection_and_emergency():
    calls = replies({'emergency': False, 'claims': ['A', 'B', 'A']}, {'emergency': True, 'claims': []})
    assert media.dispatch(b'{"text":"private"}')[0] == 400
    assert not calls
    data = json.dumps({'text': 'My name is Arun, two claims.', 'confirm': True}).encode()
    assert media.dispatch(data) == (200, {'claims': ['A', 'B']})
    assert len(calls) == 1 and 'Arun' not in str(calls)
    assert media.dispatch(data) == (200, {'emergency': True})


def test_local_route_matches_vercel():
    from api.analyze import handler
    from fastapi.testclient import TestClient
    from server.app import app
    c = TestClient(app, base_url='http://127.0.0.1:8743', headers={'X-ClaimWell': '1'})
    replies(dict(medical=False, query='', english=''))
    claim = {'claim': 'Sports', 'confirm': True}
    assert c.post('/api/analyze', json=claim).json() == handler.dispatch(body('Sports'))[1]
    assert c.post('/api/analyze', json=claim, headers={'origin': 'https://example.org'}).status_code == 403
    assert c.post('/api/analyze', json=dict(claim, claim='x' * 8192)).status_code == 413
    assert c.get('/api/analyze').status_code == 405


@pytest.mark.parametrize('claim,short,reason,advice', [
    ('क्या चाय से मदद मिलती है?', 'असर अलग हो सकता है।', 'एक परिणाम बदला। दूसरा नहीं।', 'डॉक्टर से पूछें।'),
    ('ଚା ପିଇଲେ ଲାଭ ହୁଏ କି?', 'ପ୍ରଭାବ ଭିନ୍ନ ହୋଇପାରେ।', 'ଗୋଟିଏ ଫଳ ବଦଳିଲା। ଅନ୍ୟଟି ନୁହେଁ।', 'ଡାକ୍ତରଙ୍କୁ ପଚାରନ୍ତୁ।'),
])
def test_original_language_retry(claim, short, reason, advice):
    calls = replies(TRIAGE, VERDICT, dict(VERDICT, short_answer=short, explanation=reason, what_to_do=advice))
    assert a.dispatch(body(claim))[1]['short_answer'] == short
    assert len(calls) == 3


def test_cache_expiry_and_key_separation(monkeypatch):
    now = [0]
    monkeypatch.setattr(a, 'time', Mock(monotonic=lambda: now[0]))
    calls = replies(*[dict(medical=False, query='', english='') for _ in range(3)])
    for timestamp, claim in [(0, 'Example'), (179, 'Example'), (180, 'Example'), (181, 'Other')]:
        now[0] = timestamp
        assert a.dispatch(body(claim))[0] == 200
    assert len(calls) == 3


def test_screenshot_payload_and_empty_result():
    calls = replies(dict(emergency=False, claims=[]))
    raw = b'{"confirm":true,"image":"iVBORw0KGgo="}'
    assert media.dispatch(raw) == (200, {'claims': []})
    data = calls[0][1]['json']['contents'][0]['parts'][1]['inlineData']
    assert data['mimeType'] == 'image/png'


def test_personal_question_includes_referral_even_if_model_omits_it():
    replies(TRIAGE, dict(VERDICT, what_to_do='Review the evidence.'))
    status, answer = a.dispatch(body('Does this apply to my mother with diabetes?'))
    assert status == 200 and 'see a doctor' in answer['what_to_do']


@pytest.mark.parametrize('value', [' models/gemini-3.5-flash-lite\n', 'gemini-3.8-flash',
                                 '   ', 'gemini-3.5-flash-lite / typo'])
def test_configured_model_recovery(monkeypatch, value, caplog):
    monkeypatch.setenv('GEMINI_MODEL', ' gemini-3.8-flash\n')
    monkeypatch.setenv('GEMINI_FALLBACK_MODEL', value)
    calls = replies(503, dict(medical=False, english='', query=''))
    assert a.dispatch(body('Sample private claim'))[0] == 200
    assert calls[0][0].endswith('gemini-3.8-flash:generateContent')
    assert calls[1][0].endswith('gemini-3.5-flash-lite:generateContent')
    assert 'Sample private claim' not in caplog.text and 'mock-credential' not in caplog.text


def test_timeout_reaches_fallback_without_logging_error_contents(caplog):
    httpx.post.side_effect = [httpx.ReadTimeout('private payload'),
                              httpx.Response(200, json={'candidates': [{'content': {'parts': [
                                  {'text': '{"medical":false,"english":"","query":""}'}
                              ]}}]})]
    assert a.dispatch(body('Sports event'))[0] == 200
    assert 'gemini-3.5-flash-lite' in httpx.post.call_args.args[0]
    assert 'private payload' not in caplog.text


def test_unavailable_fallback_bounded_and_no_cache(monkeypatch):
    monkeypatch.setattr(a.time, 'sleep', Mock())
    calls = replies(503, 503, 503)
    assert a.dispatch(body('Temporary outage'))[0] == 503
    assert len(calls) == 3 and not a._cache


def test_invalid_fallback_model_id_uses_documented_default(monkeypatch):
    monkeypatch.setenv('GEMINI_FALLBACK_MODEL', 'gemini-nonexistent')
    calls = replies(503, 404, dict(medical=False, english='', query=''))
    assert a.dispatch(body('Example'))[0] == 200
    assert calls[-1][0].endswith('gemini-3.5-flash-lite:generateContent')
