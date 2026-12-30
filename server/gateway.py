"""Stateless API shared between loopback and Vercel. Never log bodies."""
import json, secrets
from . import live

from threading import Lock
from concurrent.futures import Future
from collections import OrderedDict
from time import monotonic
from hashlib import sha256
_cache=OrderedDict()
_inflight={}
_lock=Lock()

# Keep public research packets briefly in process. No text, addresses or article URLs as keys.
def cached(terms):
    key=sha256(terms.casefold().encode()).digest()
    with _lock:
        now=monotonic()
        for expired in [k for k,(at,_) in _cache.items() if now-at>=180]:
            del _cache[expired]
        if key in _cache:
            _cache.move_to_end(key)
            return dict(_cache[key][1],cached=True)
        flight=_inflight.get(key)
        if flight is None:
            flight=_inflight[key]=Future()
            leader=True
        else:
            leader=False
    if not leader:
        # Share partial responses and exceptions too. A timeout must not launch
        # a second round of requests while the first is still running.
        return flight.result(timeout=28)
    try:
        data=live.live(terms)
        sources=data.get('providers',{})
        if sources.get('PubMed')=='ok' and sources.get('Europe PMC')!='unavailable':
            with _lock:
                _cache[key]=(monotonic(),data)
                _cache.move_to_end(key)
                while len(_cache)>64:_cache.popitem(last=False)
        flight.set_result(data)
        return data
    except BaseException as exc:
        flight.set_exception(exc)
        raise
    finally:
        with _lock:_inflight.pop(key,None)

def dispatch(body,client='local'):
    if len(body)>1024:return 413,{'error':'size'}
    try:
        data=json.loads(body)
        if not isinstance(data,dict) or data.get('confirm') is not True:raise ValueError()
        if set(data)=={'confirm','issue','topic'}:
            if data['issue'] not in ['wording','source','translation','safety','missing']:raise ValueError()
            if data['topic'] not in ['general','research','india','checker','library','media']:raise ValueError()
            if not live.allow(client):return 429,{'error':'limit'}
            receipt=secrets.token_hex(5)
            # Finite categories only. No personal data, source text, address or query.
            print(json.dumps(dict(event='correction',area=data['topic'],kind=data['issue'],receipt=receipt)),flush=True)
            return 200,{'receipt':receipt}
        if set(data)=={'confirm','terms'}:
            terms=live.normalize_terms(data['terms'])
            if not live.allow(client):return 429,{'error':'limit'}
            return 200,cached(terms)
        if set(data)=={'confirm','url'} and isinstance(data['url'],str):
            from .connectors import article,article_parts
            article_parts(data['url'])
            if not live.allow(client):return 429,{'error':'limit'}
            return 200,{'text':article(data['url'])}
    except (ValueError,TypeError,RecursionError):pass
    except Exception:return 503,{'error':'unavailable'}
    return 400,{'error':'invalid'}
