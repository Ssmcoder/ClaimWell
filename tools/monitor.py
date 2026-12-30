"""A failing Actions job sends normal workflow notifications. Never print requests or responses."""
from datetime import date, timedelta
import sys,json
from pathlib import Path
from urllib.request import urlopen,Request

def dates(today):
    catalog=json.loads(Path('server/catalog.json').read_text(encoding='utf8'))
    entries={r['id']:r for r in catalog}
    entries['journal-index']={'checked':json.loads(Path('server/jras.json').read_text(encoding='utf8'))['asof']}
    for f in ('briefs','india','sourced'):
        entries.update(json.loads(Path('src/'+f+'.json').read_text(encoding='utf8')))
    return [k for k,note in entries.items() if date.fromisoformat(note['checked'])+timedelta(days=76)<=today]

def uptime():
    host='https://claimwell.vercel.app'
    with urlopen(host,timeout=18) as res:
        if res.status!=200 or b'/assets/index-' not in res.read(6000):raise ValueError()
    req=Request(host+'/api/research',data=b'{"terms":"physical activity","confirm":true}',headers={'Content-Type':'application/json','X-ClaimWell':'1','Origin':host})
    with urlopen(req,timeout=36) as res:
        result=json.load(res)
        if not result.get('records') or not any(result['providers'].get(k)=='ok' for k in ('PubMed','Europe PMC')):raise ValueError()

if __name__=='__main__':
    if sys.argv[1]=='dates':
        due=dates(date.today())
        if due:sys.exit('::error::Review due in 14 days or less for source IDs '+', '.join(due))
    else:
        try:uptime()
        except Exception:sys.exit('::error::The website or research service failed the public availability check.')
