"""Optional change monitor. Run manually or opt in via CW_MONITOR=1.
Keeps validators and dates, never copies medical source text into the database."""
from urllib.parse import urlsplit
import asyncio,httpx,os
from . import policy as p
def _record(item,source,tag,code):
    from .app import db,now
    with db() as c:
        previous=c.execute('SELECT * FROM monitor WHERE source=?',(source['id'],)).fetchone()
        change=code in ('404','410') or bool(code=='200' and previous and previous['tag'] and tag and tag!=previous['tag'])
        if change and (not previous or previous['tag']!=tag or previous['status']!=code):
            c.execute("INSERT INTO audit(subject,version,action,reason,created) VALUES(?,?,'hold','Source changed',?)",(item['id'],p.digest(item),now()))
        c.execute('INSERT OR REPLACE INTO monitor VALUES(?,?,?,?)',(source['id'],tag if code=='200' else previous['tag'] if previous else '',code,now()))

async def scan():
    async with httpx.AsyncClient(timeout=8,trust_env=False,follow_redirects=False) as client:
        for item in p.CATALOG:
            for source in item['sources']:
                if not p.allowed_source(source):continue
                code='unavailable';tag=''
                try:
                    r=await client.head(source['url'])
                    tag=(r.headers.get('last-modified') or r.headers.get('etag') or '')[:120]
                    code=str(r.status_code)
                except httpx.HTTPError:pass
                await asyncio.to_thread(_record,item,source,tag,code)
                await asyncio.sleep(.45)
async def schedule():
    while True:
        await scan()
        await asyncio.sleep(24*3600)
if __name__=='__main__':asyncio.run(scan())
