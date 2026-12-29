// No private message, health result or user-specific response is cached.
const version='cw-shell-1', pending=new Map()
self.addEventListener('install',e=>e.waitUntil(caches.open(version).then(c=>c.addAll(['/offline.html','/mark.svg'])).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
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
 if(r.mode==='navigate'&&r.method==='GET')event.respondWith(fetch(r).catch(()=>caches.match('/offline.html')))
})
self.addEventListener('message',e=>{
 if(e.data?.key&&e.ports[0]){
 const r=pending.get(e.data.key);pending.delete(e.data.key);e.ports[0].postMessage(r||null)
 }
})
