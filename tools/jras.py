"""Refresh a public metadata-only backup of the CCRAS journal index."""
import datetime as dt
import json
from pathlib import Path
import sys
from urllib.request import Request, urlopen

url='https://api.crossref.org/journals/2581-9895/works?rows=1000&select=title,DOI,ISSN,published,update-to'
def refresh():
    if len(sys.argv)==2:
        rows=json.loads(Path(sys.argv[1]).read_text(encoding='utf8'))
    else:
        with urlopen(Request(url,headers={'User-Agent':'ClaimWell/1.0 (https://claimwell.vercel.app)'}),timeout=60) as r:
            page=json.load(r)['message']
        rows=page['items']
        if len(rows)!=page['total-results']:raise ValueError('Incomplete journal list')
    if len(rows)<200:raise ValueError('Unexpected journal size')
    data=[]
    for row in rows:
        if '2581-9895' not in row.get('ISSN',[]) or row.get('update-to') or row.get('updated-by'):continue
        if not row.get('title') or not row.get('DOI'):continue
        data.append({k:row[k] for k in ['title','DOI','ISSN','published']})
    body={'source':url,'asof':dt.datetime.now(dt.timezone.utc).date().isoformat(),'items':sorted(data,key=lambda i:i['DOI'])}
    Path('server/jras.json').write_text(json.dumps(body,ensure_ascii=False,indent=1)+'\n',encoding='utf8')
    print(len(data),'citation records')
if __name__=='__main__':refresh()
