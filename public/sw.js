// Keep public shell assets separate from one-use shares. API traffic is never cached.
const version='cw-shell-REVISION', shareCache='cw-share-pending'
const files=['/','/offline.html','/mark.svg','/hero.svg','/font/dm.woff2','/microphone.js','/ort/shruti-0.2.0.mjs','/manifest.webmanifest','/semantic/topics.json','/semantic/index.json','/semantic/mini.bin', .../* FILES */[]]
// One bounded, encrypted payload per share. The one-use key is carried
// only in the navigation fragment, never stored with the cached bytes.
const ttl=60000, cap=9000000
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
const unhex=s=>Uint8Array.from(s.match(/../g),p=>parseInt(p,16))
const entryPath=id=>location.origin+'/__share/'+id
const keyFor=secret=>crypto.subtle.importKey('raw',secret,'AES-GCM',false,['encrypt','decrypt'])

async function sweep(cache){
 const keys=await cache.keys()
 const valid=[]
 for(const key of keys){
   const stamp=Number(new URL(key.url).pathname.split('/').at(-1).split('-')[0])
   if(!stamp||stamp>Date.now()||Date.now()-stamp>=ttl)await cache.delete(key)
   else valid.push(key)
 }
 for(const extra of valid.slice(0,-8))await cache.delete(extra)
}

async function receive(request){
 const length=request.headers.get('content-length')
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>cap))return new Response('Share a smaller file.',{status:413})
 const type=request.headers.get('content-type')||''
 if(!/^multipart\/form-data\s*;/i.test(type)||!request.body)return new Response('Use a shared file or text.',{status:415})
 const reader=request.body.getReader(), parts=[]
 let size=0
 for(;;){
   const {done,value}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>cap){await reader.cancel();return new Response('Share a smaller file.',{status:413})}
   parts.push(value)
 }
 const form=await new Response(new Blob(parts),{headers:{'Content-Type':type}}).formData()
 const image=form.get('image')
 if(image instanceof Blob&&image.size>8388608)return new Response('Share an image up to 8 MB.',{status:413})
 const clean=new FormData()
 clean.set('text',String(form.get('text')||'').slice(0,16000))
 clean.set('url',String(form.get('url')||'').slice(0,480))
 if(image instanceof Blob && image.size)clean.set('image',image,'shared-image')
 const cache=await caches.open(shareCache)
 const id=Date.now()+'-'+crypto.randomUUID(), key=crypto.getRandomValues(new Uint8Array(32)), iv=crypto.getRandomValues(new Uint8Array(12))
 const payload=new Response(clean)
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},await keyFor(key),await payload.arrayBuffer())
 await cache.put(entryPath(id),new Response(encrypted,{headers:{'X-IV':hex(iv),'X-Form-Type':payload.headers.get('content-type')}}))
 await sweep(cache)
 setTimeout(()=>cache.delete(entryPath(id)).catch(()=>{}),ttl)
 return Response.redirect(location.origin+'/#incoming-'+id+'.'+hex(key),303)
}
async function take(token){
 if(!/^\d{13}-[0-9a-f-]{36}\.[0-9a-f]{64}$/.test(token))return null
 const [id,secret]=token.split('.')
 const cache=await caches.open(shareCache)
 await sweep(cache)
 const item=await cache.match(entryPath(id))
 if(!item)return null
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:unhex(item.headers.get('X-IV'))},await keyFor(unhex(secret)),await item.arrayBuffer())
 // Only the consumer that successfully deletes this entry may read it.
 if(!await cache.delete(entryPath(id))||Date.now()-Number(id.split('-')[0])>=ttl)return null
 const form=await new Response(raw,{headers:{'Content-Type':item.headers.get('X-Form-Type')}}).formData()
 return {text:form.get('text'),url:form.get('url'),image:form.get('image')}
}

self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(version)
 await cache.addAll(files.map(file=>new Request(file,{cache:'reload',credentials:'omit'})))
 await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('cw-shell-')&&key!==version)await caches.delete(key)
 await self.clients.claim()
 await caches.open(shareCache).then(sweep).catch(()=>{})
})()))
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url)
 if(u.origin!==location.origin)return
 if(r.method==='POST'&&u.pathname==='/receive'){
   event.respondWith(receive(r).catch(()=>new Response('Cannot open this share. Use the editor instead.',{status:400})))
   return
 }
 if(r.method!=='GET'||u.search||!files.includes(u.pathname))return
 event.respondWith((async()=>{
   const cache=await caches.open(version)
   if(r.mode==='navigate'){
     await caches.open(shareCache).then(sweep).catch(()=>{})
     try{const fresh=await fetch(r);if(fresh.ok)return fresh}catch{}
   }
   return (await cache.match(u.pathname))||fetch(r)
 })())
})
self.addEventListener('message',e=>{
 const port=e.ports[0]
 if(!port||typeof e.data?.key!=='string'||e.origin!==location.origin)return
 e.waitUntil(take(e.data.key).catch(()=>null).then(data=>port.postMessage(data)))
})
