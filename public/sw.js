// Only cache fingerprinted public files. Never intercept health requests, query strings or API traffic.
const version='cw-shell-REVISION', pending=new Map()
const files=['/','/offline.html','/mark.svg','/hero.svg','/font/dm.woff2','/manifest.webmanifest','/semantic/topics.json','/semantic/index.json','/semantic/mini.bin', .../* FILES */[]]
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(version)
 await cache.addAll(files.map(file=>new Request(file,{cache:'reload',credentials:'omit'})))
 await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('cw-shell-')&&key!==version)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url)
 if(u.origin!==location.origin)return
 if(r.method==='POST'&&u.pathname==='/receive'){
   event.respondWith((async()=>{
     if(Number(r.headers.get('Content-Length'))>9000000)return new Response('Share a smaller file.',{status:413})
     const f=await r.formData(),id=crypto.randomUUID()
     const image=f.get('image')
     pending.set(id,{text:String(f.get('text')||'').slice(0,16000),url:String(f.get('url')||'').slice(0,480),image:image&&image.size<=8388608?image:null})
     setTimeout(()=>pending.delete(id),60000)
     return Response.redirect('/#incoming-'+id,303)
   })());return
 }
 if(r.method!=='GET'||u.search||!files.includes(u.pathname))return
 event.respondWith((async()=>{
   const cache=await caches.open(version)
   if(r.mode==='navigate'){
     try{const fresh=await fetch(r);if(fresh.ok)return fresh}catch{}
   }
   return (await cache.match(u.pathname))||fetch(r)
 })())
})
self.addEventListener('message',e=>{
 if(e.data?.key&&e.ports[0]){
 const r=pending.get(e.data.key);pending.delete(e.data.key);e.ports[0].postMessage(r||null)
 }
})
