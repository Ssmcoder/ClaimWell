"""Stateless API shared between loopback and Vercel. Never log bodies."""
import json
from . import live

def dispatch(body):
    if len(body)>1024:return 413,{'error':'size'}
    try:
        data=json.loads(body)
        if not isinstance(data,dict) or data.get('confirm') is not True:raise ValueError()
        if set(data)=={'confirm','terms'}:
            terms=live.normalize_terms(data['terms'])
            if not live.allow():return 429,{'error':'limit'}
            return 200,live.live(terms)
        if set(data)=={'confirm','url'} and isinstance(data['url'],str):
            from .connectors import article,article_parts
            article_parts(data['url'])
            if not live.allow():return 429,{'error':'limit'}
            return 200,{'text':article(data['url'])}
    except (ValueError,TypeError,RecursionError):pass
    except Exception:return 503,{'error':'unavailable'}
    return 400,{'error':'invalid'}
